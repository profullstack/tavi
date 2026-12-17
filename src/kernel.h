#ifndef TAVI_H
#define TAVI_H
#include <stddef.h>
#include <stdint.h>
const char *tavi_html(void);
int tavi_fields(void);
const char *tavi_prompt(void);
const char *tavi_ui_title(void);
const char *tavi_ui_subtitle(void);
const char *tavi_ui_input(void);
const char *tavi_ui_sample(void);
const char *tavi_ui_action(void);
const char *tavi_ui_clear(void);
int tavi_is_text(int i);
int tavi_widget(int i);
const char *tavi_label(int i);
void tavi_eval(const uint8_t *data, size_t size, double *out);
#endif
