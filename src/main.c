#include "kernel.h"
#include <stdio.h>
#include <stdlib.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
int main(void) {
    uint8_t *p = NULL;
    size_t n=0, cap=0;
#if TAVI_INPUT
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    for (;;) {
        if (cap==n) {
            if (cap>SIZE_MAX/2) { free(p); return 2; }
            cap=cap?cap*2:65536;
            void *buf=realloc(p,cap);
            if (!buf) { free(p); fputs("Input too large\n",stderr); return 2; }
            p=(uint8_t *)buf;
        }
        size_t got=fread(p+n,1,cap-n,stdin);
        if (!got) break;
        n+=got;
    }
    if (ferror(stdin)) { perror("stdin"); free(p); return 1; }
#endif
    double out[64];
    tavi_eval(p,n,out);
    for (int i=0; i<tavi_fields(); i++) {
        const char *label=tavi_label(i);
        printf("%s%s%.15g\n",label,*label?": ":"",out[i]);
    }
    free(p);
    return 0;
}
