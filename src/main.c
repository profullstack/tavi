#include "kernel.h"
#include <stdio.h>
#include <stdlib.h>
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
int main(void) {
    uint8_t *p = NULL;
    size_t n=0, cap=0;
#if TAVI_INPUT
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    int interactive=0;
#if TAVI_TEXT
    interactive=TAVI_TTY;
    if(interactive){ fputs(tavi_prompt(),stderr); fflush(stderr); }
#endif
    for (;;) {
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
        size_t got=fread(p+n,1,cap-n,stdin);
        if (!got) break;
        n+=got;
    }
    if (ferror(stdin)) { perror("stdin"); free(p); return 1; }
#endif
    double out[64];
    tavi_eval(p,n,out);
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
    free(p);
    return 0;
#endif
}
