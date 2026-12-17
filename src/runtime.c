#include "kernel.h"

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
