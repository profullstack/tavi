#ifndef TAVI_H
#define TAVI_H
#include <stddef.h>
#include <stdint.h>
int tavi_fields(void);
const char *tavi_prompt(void);
int tavi_is_text(int i);
int tavi_widget(int i);
const char *tavi_label(int i);
void tavi_eval(const uint8_t *data, size_t size, double *out);
#endif
