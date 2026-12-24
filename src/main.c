// A full-language program brings its own engine and entry point.
#if TAVI_ENGINE
#include "engine.c"
#else
#include "kernel.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#define TAVI_TTY _isatty(0)
#else
#include <unistd.h>
#define TAVI_TTY isatty(0)
#endif
#ifdef TAVI_HQTUI
int tavi_dashboard(const uint8_t *,size_t,const double *);
#endif
#if TAVI_CLI
static void usage(FILE *dest,const char *name) {
    fprintf(dest,"Usage: %s [--] [TEXT ...]\n       %s --file PATH | --input TEXT\n",name,name);
    if(*tavi_ui_action())fprintf(dest,"  --sample   %s\n",tavi_ui_action());
    fputs("Without arguments, read stdin or prompt for one line. Use -- before a literal dash.\n",dest);
    fputs("Options: -h, --help   -V, --version   -f, --file PATH   --input TEXT\n",dest);
}
#endif
int main(int argc,char **argv) {
#if TAVI_HTML
    if(argc>1){ fputs("HTML apps write a document to stdout. Use tavi web for a browser build.\n",stderr);return 2; }
    return fputs(tavi_html(),stdout)==EOF?1:0;
#endif
    double out[64];
    uint8_t *p = NULL;
    size_t n=0, cap=0;
#if TAVI_INPUT
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    FILE *source=stdin;
#if TAVI_CLI
    if(argc>1){
        const char *flag=argv[1];
        if(!strcmp(flag,"--sample") && *tavi_ui_action()){
            if(argc!=2){usage(stderr,argv[0]);return 2;}
            n=strlen(tavi_ui_sample());
            p=malloc(n+1);
            if(!p)return 2;
            memcpy(p,tavi_ui_sample(),n+1);
            source=NULL;
        }else if(!strcmp(flag,"--help")||!strcmp(flag,"-h")){usage(stdout,argv[0]);return 0;}
        else if(!strcmp(flag,"--version")||!strcmp(flag,"-V")){puts("Built with Tavi " TAVI_VERSION);return 0;}
        else if(!strcmp(flag,"--file")||!strcmp(flag,"-f")||!strcmp(flag,"--input-file")){
            if(argc!=3){usage(stderr,argv[0]);return 2;}
            if(strcmp(argv[2],"-")){
                source=fopen(argv[2],"rb");
                if(!source){perror(argv[2]);return 1;}
            }
        }else{
            int start=1;
            if(!strcmp(flag,"--input")){
                if(argc!=3){usage(stderr,argv[0]);return 2;}
                start=2;
            }else if(!strcmp(flag,"--"))start=2;
            else if(flag[0]=='-'){usage(stderr,argv[0]);return 2;}
            for(int j=start;j<argc;j++)cap+=strlen(argv[j])+1;
            p=malloc(cap?cap:1);
            if(!p)return 2;
            for(int j=start;j<argc;j++){
                size_t len=strlen(argv[j]);
                if(j!=start)p[n++]=' ';
                memcpy(p+n,argv[j],len);
                n+=len;
            }
            source=NULL;
        }
    }
#endif
    int interactive=0;
#if TAVI_TEXT
    interactive=source==stdin && TAVI_TTY;
    if(interactive){ fputs(tavi_prompt(),stderr); fflush(stderr); }
#endif
#if defined(TAVI_STREAM) && !defined(_WIN32)
    if(source==stdin && !interactive){
        extern int tavi_stream(double *);
        if(tavi_stream(out)){perror("read");return 1;}
        goto output;
    }
#endif
    while (source) {
        if (cap==n) {
            if (cap>SIZE_MAX/2) { free(p); return 2; }
            cap=cap?cap*2:65536;
            void *buf=realloc(p,cap);
            if (!buf) { free(p); fputs("Input too large\n",stderr); return 2; }
            p=(uint8_t *)buf;
        }
        if(interactive){
            int c=fgetc(stdin);
            if(c==EOF || c=='\n'){
                if(n && p[n-1]=='\r') --n;
                break;
            }
            p[n++]=(uint8_t)c;
            continue;
        }
        size_t got=fread(p+n,1,cap-n,source);
        if (!got) break;
        n+=got;
    }
    if(source && ferror(source)){perror("read");free(p);return 1;}
    if(source && source!=stdin)fclose(source);
#endif
    tavi_eval(p,n,out);
#if defined(TAVI_STREAM) && !defined(_WIN32)
output:
#endif
#ifdef TAVI_HQTUI
    int status=tavi_dashboard(p,n,out);
    free(p);
    return status;
#else
    for (int i=0; i<tavi_fields(); i++) {
        const char *label=tavi_label(i);
#if TAVI_TEXT
        if(tavi_is_text(i)){
            if(*label) printf("%s: ",label);
            if(n) fwrite(p,1,n,stdout);
            putchar('\n');
            continue;
        }
#endif
        printf("%s%s%.15g\n",label,*label?": ":"",out[i]);
    }
#if TAVI_CHARTS
    for(int k=0;k<tavi_charts();k++){
        int size=tavi_chart_size(k),kind=tavi_chart_type(k);
        double buf[8193];
        tavi_chart_layout(k,out,buf);
        printf("%s\n",tavi_chart_title(k));
        const char *blocks[]={"▁","▂","▃","▄","▅","▆","▇","█"};
        for(int j=0;j<size;j++){
            if(size>64 && (j*64/size)==((j+1)*64/size))continue;
            double ratio=buf[size+j];
            if((kind==4||kind==5)&&j)ratio-=buf[size+j-1];
            int level=(int)(ratio*7+0.5);
            fputs(blocks[level<0?0:level>7?7:level],stdout);
        }
        putchar('\n');
        for(int j=0;j<size;j++){
            const char *lab=tavi_chart_label(k,j);
            printf("%s%s%.15g%s",lab,*lab?" ":"",buf[j],j==size-1?"\n":"  ");
        }
    }
#endif
    free(p);
    return 0;
#endif
}
#endif
