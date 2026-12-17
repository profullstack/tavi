#define _POSIX_C_SOURCE 200809L
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#ifdef TAVI
#include "kernel.h"
#elif defined(CPP)
#include <algorithm>
#elif defined(TUNED)
#include <immintrin.h>
#endif
static uint64_t ns(void){
    struct timespec t; clock_gettime(CLOCK_MONOTONIC,&t);
    return (uint64_t)t.tv_sec*1000000000+t.tv_nsec;
}
static size_t scan(const uint8_t *p,size_t n){
    size_t sum=0;
#ifdef TAVI
    double out[1]; tavi_eval(p,n,out); return (size_t)out[0];
#elif defined(WORDS)
    int prev=1;
#if defined(TUNED) && defined(__AVX512BW__)
    for(;n>=64;p+=64,n-=64){
        __m512i b=_mm512_loadu_si512(p);
        uint64_t mask=_mm512_cmpeq_epi8_mask(b,_mm512_set1_epi8(32)) |
          _mm512_cmple_epu8_mask(_mm512_sub_epi8(b,_mm512_set1_epi8(9)),_mm512_set1_epi8(4));
        sum+=__builtin_popcountll((mask<<1 | prev) & ~mask);
        prev=mask>>63;
    }
#endif
    for(size_t i=0;i<n;i++){
        int sep=p[i]==32 || (p[i]>=9 && p[i]<=13);
        sum+=prev & !sep;
        prev=sep;
    }
#elif defined(CPP)
    return (size_t)std::count(p,p+n,10);
#else
#if defined(TUNED) && defined(__AVX512BW__)
    for(;n>=64;p+=64,n-=64)
        sum+=__builtin_popcountll(_mm512_cmpeq_epi8_mask(_mm512_loadu_si512(p),_mm512_set1_epi8(10)));
#elif defined(TUNED) && defined(__AVX2__)
    for(;n>=32;p+=32,n-=32)
        sum+=__builtin_popcount(_mm256_movemask_epi8(_mm256_cmpeq_epi8(_mm256_loadu_si256((const __m256i*)p),_mm256_set1_epi8(10))));
#endif
    for(size_t i=0;i<n;i++) sum+=p[i]==10;
#endif
    return sum;
}
int main(int argc,char**argv){
    (void)argc;
    FILE*f=fopen(argv[1],"rb"); if(!f)return 1;
    fseek(f,0,SEEK_END);size_t n=(size_t)ftell(f);rewind(f);
    uint8_t *p=(uint8_t*)malloc(n);
    if(!p||fread(p,1,n,f)!=n)return 1;
    fclose(f);
    for(int j=0;j<14;j++){
        __asm__ volatile("" ::: "memory");
        uint64_t start=ns();size_t r=scan(p,n);uint64_t end=ns();
        printf("%zu %llu\n",r,(unsigned long long)(end-start));
    }
    free(p);
}
