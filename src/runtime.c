#include "kernel.h"
#if defined(__AVX512BW__) || defined(__AVX2__)
#include <immintrin.h>
#endif

// Each lane sees at most 255 hits before widening. Only the tail is scalar.
static inline size_t count(const uint8_t *p, size_t n, uint8_t needle) {
    size_t total = 0;
    while (n >= 255*64) {
        uint8_t lane[64] = {0};
        for (size_t k=0; k<255; k++)
            for (size_t j=0; j<64; j++)
                lane[j] += p[64*k+j] == needle;
        for (size_t j=0; j<64; j++) total += lane[j];
        p += 255*64;
        n -= 255*64;
    }
    for (size_t i=0; i<n; i++) total += p[i] == needle;
    return total;
}

static inline int space(uint8_t b) {
    return b == 32 || (b >= 9 && b <= 13);
}
#if defined(__AVX512BW__) && defined(__POPCNT__)
// The six ASCII delimiters have distinct low nibbles. Shuffle a candidate
// per byte, then compare the full byte to reject other codes and UTF-8 bytes.
static inline uint64_t separators(__m512i b) {
    const __m128i table=_mm_setr_epi8(32,-1,-1,-1,-1,-1,-1,-1,-1,9,10,11,12,13,-1,-1);
    return _mm512_cmpeq_epi8_mask(b,_mm512_shuffle_epi8(_mm512_broadcast_i32x4(table),b));
}
#endif
static inline size_t words(const uint8_t *p, size_t n) {
    size_t total = 0;
    int prev = 1;
    // Bit i marks a separator. Shift by one, carrying the preceding block's
    // last bit, then count separator -> nonseparator transitions.
#if defined(__AVX512BW__) && defined(__POPCNT__)
    while (n >= 256) {
        uint64_t a=separators(_mm512_loadu_si512(p));
        uint64_t b=separators(_mm512_loadu_si512(p+64));
        uint64_t c=separators(_mm512_loadu_si512(p+128));
        uint64_t d=separators(_mm512_loadu_si512(p+192));
        total+=__builtin_popcountll(~a & ((a<<1) | (unsigned)prev))
             + __builtin_popcountll(~b & ((b<<1) | (a>>63)))
             + __builtin_popcountll(~c & ((c<<1) | (b>>63)))
             + __builtin_popcountll(~d & ((d<<1) | (c>>63)));
        prev=(int)(d>>63);
        p+=256; n-=256;
    }
    while (n >= 64) {
        uint64_t sep=separators(_mm512_loadu_si512(p));
        total += __builtin_popcountll(~sep & ((sep<<1) | (unsigned)prev));
        prev = (int)(sep >> 63);
        p += 64; n -= 64;
    }
#elif defined(__AVX2__) && defined(__POPCNT__)
    while (n >= 32) {
        __m256i b = _mm256_loadu_si256((const __m256i*)p);
        __m256i offset = _mm256_sub_epi8(b,_mm256_set1_epi8(9));
        __m256i low = _mm256_min_epu8(offset,_mm256_set1_epi8(4));
        uint32_t sep = (uint32_t)_mm256_movemask_epi8(_mm256_or_si256(
          _mm256_cmpeq_epi8(low,offset), _mm256_cmpeq_epi8(b,_mm256_set1_epi8(32))));
        total += __builtin_popcount(~sep & ((sep<<1) | (unsigned)prev));
        prev = (int)(sep >> 31);
        p += 32; n -= 32;
    }
#endif
    for (size_t i=0; i<n; i++) {
        int sep = space(p[i]);
        total += prev & !sep;
        prev = sep;
    }
    return total;
}
static inline size_t chars(const uint8_t *p, size_t n) {
    size_t total = 0;
    for (size_t i=0; i<n; i++) total += (p[i] & 192) != 128;
    return total;
}
