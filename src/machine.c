// Native host for a Tavi program importing machine readings from hqtui.
#define _DEFAULT_SOURCE
#define _DARWIN_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#include "kernel.h"
#include "machine.h"
#include <errno.h>
#include <math.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/statvfs.h>
#include <sys/ioctl.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <ifaddrs.h>
#include <mach/mach.h>
#include <net/if.h>
#include <sys/sysctl.h>
#include <sys/time.h>
#elif !defined(__linux__)
#error "Tavi machine stats require Linux or macOS"
#endif

#define GIB 1073741824.0
int tavi_dashboard(const uint8_t *,size_t,const double *);
struct tavi_snapshot machine;
typedef struct { double ticks, idle, rx, tx, at; } counters;
static double now(void){
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC,&ts);
    return ts.tv_sec+ts.tv_nsec/1e9;
}
static counters sample(void){
    counters s={NAN,NAN,NAN,NAN,now()};
    machine=(struct tavi_snapshot){NAN,NAN,NAN,NAN,NAN,NAN,NAN,NAN,NAN,NAN};
    struct statvfs disk;
    if(!statvfs(".",&disk)){
        machine.diskTotal=(double)disk.f_blocks*disk.f_frsize/GIB;
        machine.diskUsed=machine.diskTotal-(double)disk.f_bavail*disk.f_frsize/GIB;
    }
    long cpus=sysconf(_SC_NPROCESSORS_ONLN);
    if(cpus>0)machine.cores=cpus;
    if(getloadavg(&machine.loadAverage,1)!=1)machine.loadAverage=NAN;
#ifdef __linux__
    FILE *f=fopen("/proc/stat","r");
    if(f){
        double user,nice,sys,idle,io,irq,soft,steal;
        if(fscanf(f,"cpu %lf %lf %lf %lf %lf %lf %lf %lf",&user,&nice,&sys,&idle,&io,&irq,&soft,&steal)==8){
            s.ticks=user+nice+sys+idle+io+irq+soft+steal;
            s.idle=idle+io;
        }
        fclose(f);
    }
    char line[512];
    f=fopen("/proc/meminfo","r");
    if(f){
        double kb,available=NAN;
        while(fgets(line,sizeof line,f)){
            if(sscanf(line,"MemTotal: %lf",&kb)==1)machine.memoryTotal=kb/1048576;
            if(sscanf(line,"MemAvailable: %lf",&kb)==1)available=kb/1048576;
        }
        machine.memoryUsed=machine.memoryTotal-available;
        fclose(f);
    }
    f=fopen("/proc/uptime","r");
    if(f){
        if(fscanf(f,"%lf",&machine.uptime)!=1)machine.uptime=NAN;
        fclose(f);
    }
    f=fopen("/proc/net/dev","r");
    if(f){
        s.rx=s.tx=0;
        while(fgets(line,sizeof line,f)){
            char name[64];
            double rx,tx;
            if(sscanf(line," %63[^:]: %lf %*s %*s %*s %*s %*s %*s %*s %lf",name,&rx,&tx)==3&&strcmp(name,"lo")){
                s.rx+=rx;
                s.tx+=tx;
            }
        }
        fclose(f);
    }
#else
    mach_port_t host=mach_host_self();
    host_cpu_load_info_data_t cpu;
    mach_msg_type_number_t count=HOST_CPU_LOAD_INFO_COUNT;
    if(host_statistics(host,HOST_CPU_LOAD_INFO,(host_info_t)&cpu,&count)==KERN_SUCCESS){
        s.idle=cpu.cpu_ticks[CPU_STATE_IDLE];
        s.ticks=0;
        for(int i=0;i<CPU_STATE_MAX;i++)s.ticks+=cpu.cpu_ticks[i];
    }
    uint64_t ram;
    size_t size=sizeof ram;
    if(!sysctlbyname("hw.memsize",&ram,&size,NULL,0))machine.memoryTotal=ram/GIB;
    vm_statistics64_data_t vm;
    count=HOST_VM_INFO64_COUNT;
    if(host_statistics64(host,HOST_VM_INFO64,(host_info64_t)&vm,&count)==KERN_SUCCESS)
        machine.memoryUsed=fmax(0,machine.memoryTotal-((double)vm.free_count+vm.inactive_count)*sysconf(_SC_PAGESIZE)/GIB);
    mach_port_deallocate(mach_task_self(),host);
    struct timeval boot;
    size=sizeof boot;
    if(!sysctlbyname("kern.boottime",&boot,&size,NULL,0))machine.uptime=difftime(time(NULL),boot.tv_sec);
    struct ifaddrs *ifs;
    if(!getifaddrs(&ifs)){
        s.rx=s.tx=0;
        for(struct ifaddrs *p=ifs;p;p=p->ifa_next){
            if(!p->ifa_addr||!p->ifa_data||p->ifa_addr->sa_family!=AF_LINK||(p->ifa_flags&IFF_LOOPBACK))continue;
            struct if_data *data=p->ifa_data;
            s.rx+=data->ifi_ibytes;
            s.tx+=data->ifi_obytes;
        }
        freeifaddrs(ifs);
    }
#endif
    return s;
}
static struct termios saved;
static int interactive=0;
static volatile sig_atomic_t stop=0;
static void quit(int sig){ (void)sig; stop=1; }
static void restore(void){
    if(interactive){
        tcsetattr(0,TCSANOW,&saved);
        fputs("\033[0m\033[?25h\033[?1049l",stdout);
        fflush(stdout);
    }
}
static void wait_for_sample(int ms){
    double until=now()+ms/1000.0;
    while(!stop){
        int left=(int)ceil((until-now())*1000);
        if(left<=0)return;
        struct pollfd key={0,POLLIN,0};
        int r=poll(&key,interactive?1:0,left);
        if(r<0&&errno==EINTR)continue;
        if(r<0){stop=1;return;}
        if(r>0){
            char c;
            if(!(key.revents&POLLIN)||read(0,&c,1)!=1||c=='q'||c=='Q'||c==27||c==3)stop=1;
        }
    }
}
static int usage(int code){
    fprintf(code?stderr:stdout,"Tavi machine stats [--once | --count N] [--interval SECONDS]\n"
        "Refresh every 0.1 to 60 seconds (default 1). Press q or Ctrl+C to quit.\n"
        "When redirected, prints one sample unless --count is supplied.\n");
    return code;
}
int main(int argc,char **argv){
    int limit=0,ms=1000;
    for(int i=1;i<argc;i++){
        if(!strcmp(argv[i],"--help")||!strcmp(argv[i],"-h"))return usage(0);
        if(!strcmp(argv[i],"--once")&&!limit)limit=1;
        else if(!strcmp(argv[i],"--count")&&!limit&&i+1<argc){
            char *end;
            long n=strtol(argv[++i],&end,10);
            if(*end||n<1||n>1000000)return usage(2);
            limit=(int)n;
        }else if(!strcmp(argv[i],"--interval")&&i+1<argc){
            char *end;
            double seconds=strtod(argv[++i],&end);
            if(*end||!isfinite(seconds)||seconds<0.1||seconds>60)return usage(2);
            ms=(int)round(seconds*1000);
        }else return usage(2);
    }
    signal(SIGINT,quit);
    signal(SIGTERM,quit);
    signal(SIGHUP,quit);
    if(limit!=1&&isatty(0)&&isatty(1)&&(!getenv("TERM")||strcmp(getenv("TERM"),"dumb"))&&!tcgetattr(0,&saved)){
        struct termios mode=saved;
        mode.c_lflag&=~(ICANON|ECHO);
        mode.c_cc[VMIN]=1;
        mode.c_cc[VTIME]=0;
        signal(SIGTSTP,quit);
        atexit(restore);
        if(!tcsetattr(0,TCSANOW,&mode)){
            interactive=1;
            fputs("\033[?1049h\033[?25l",stdout);
            fflush(stdout);
        }
    }
    if(!interactive&&!limit)limit=1;
    counters last=sample();
    wait_for_sample(ms<200?ms:200);
    for(int frame=1;!stop;frame++){
        counters cur=sample();
        double dt=cur.at-last.at,total=cur.ticks-last.ticks;
        if(total>0)machine.cpuPercent=fmin(100,fmax(0,100*(1-(cur.idle-last.idle)/total)));
        if(dt>0&&cur.rx>=last.rx)machine.downloadRate=(cur.rx-last.rx)/dt/1024;
        if(dt>0&&cur.tx>=last.tx)machine.uploadRate=(cur.tx-last.tx)/dt/1024;
        last=cur;
        double result[64];
        tavi_eval(NULL,0,result);
        if(interactive)fputs("\033[H\033[J",stdout);
        struct winsize ws;
        int lines=4+tavi_fields();
        for(int i=0;i<tavi_fields();i++)if(tavi_widget(i))lines++;
        if(interactive&&!ioctl(1,TIOCGWINSZ,&ws)&&((ws.ws_row&&ws.ws_row<=lines)||(ws.ws_col&&ws.ws_col<32))){
            printf("Resize to 32 x %d or larger. q quits.",lines+1);
        }else{
            if(tavi_dashboard(NULL,0,result))return 1;
            if(interactive){
                time_t t=time(NULL);
                char clock[32];
                strftime(clock,sizeof clock,"%H:%M:%S",localtime(&t));
                printf(" %s   %.2gs   q quit",clock,ms/1000.0);
            }
        }
        fflush(stdout);
        if(frame==limit)break;
        wait_for_sample(ms);
    }
    return 0;
}
