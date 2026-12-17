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
static inline size_t words(const uint8_t *p, size_t n) {
    size_t total = 0;
    int prev = 1;
    // Bit i marks a separator. Shift by one, carrying the preceding block's
    // last bit, then count separator -> nonseparator transitions.
#if defined(__AVX512BW__) && defined(__POPCNT__)
    while (n >= 64) {
        __m512i b = _mm512_loadu_si512(p);
        uint64_t sep = _mm512_cmpeq_epi8_mask(b, _mm512_set1_epi8(32)) |
          _mm512_cmple_epu8_mask(_mm512_sub_epi8(b,_mm512_set1_epi8(9)),_mm512_set1_epi8(4));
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
