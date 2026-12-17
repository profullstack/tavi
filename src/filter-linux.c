// Small Linux x86-64 entry point for native count-only stdin filters.
// No libc startup, heap, locale or floating-point formatting is required.
#include "kernel.h"
#include <asm/unistd.h>
#include <asm/ioctls.h>
#include <asm/termbits.h>
#include <errno.h>
extern int tavi_stream(double *);
static long call3(long number,long a,long b,long c){
    long result;
    __asm__ volatile("syscall":"=a"(result):"a"(number),"D"(a),"S"(b),"d"(c):"rcx","r11","memory","cc");
    return result;
}
static int send_all(int fd,const char *buf,size_t n){
    while(n){
        long sent=call3(__NR_write,fd,(long)buf,n);
        if(sent==-EINTR)continue;
        if(sent<=0)return -1;
        buf+=sent;
        n-=(size_t)sent;
    }
    return 0;
}
static int text(int fd,const char *s){
    size_t n=0;
    while(s[n])n++;
    return send_all(fd,s,n);
}
static int terminal,done;
long tavi_filter_read(uint8_t *buf,size_t capacity){
    if(done)return 0;
    size_t n=0;
    while(n<capacity){
        long value=call3(__NR_read,0,(long)(buf+n),terminal?1:capacity);
        if(value==-EINTR)continue;
        if(value<0)return -1;
        if(!terminal)return value;
        if(!value||buf[n]=='\n'){
            done=1;
            if(n&&buf[n-1]=='\r')n--;
            break;
        }
        n++;
    }
    return (long)n;
}
static int filter(void){
#if TAVI_TEXT
    struct termios settings;
    terminal=call3(__NR_ioctl,0,TCGETS,(long)&settings)==0;
    if(terminal)text(2,tavi_prompt());
#endif
    double values[64];
    if(tavi_stream(values)){text(2,"Cannot read stdin\n");return 1;}
    char output[64*21];
    size_t n=0;
    for(int i=0;i<tavi_fields();i++){
        const char *label=tavi_label(i);
        if(*label){
            if(send_all(1,output,n)||text(1,label)||text(1,": "))return 1;
            n=0;
        }
        uint64_t x=(uint64_t)values[i];
        char digits[20];
        int used=0;
        do{digits[used++]=(char)('0'+x%10);x/=10;}while(x);
        while(used)output[n++]=digits[--used];
        output[n++]='\n';
    }
    return send_all(1,output,n)!=0;
}
__asm__(".text\n.global _start\n_start:\n xor %ebp,%ebp\n and $-16,%rsp\n call tavi_start\n");
__attribute__((noreturn,used)) void tavi_start(void){
    call3(__NR_exit,filter(),0,0);
    __builtin_unreachable();
}
