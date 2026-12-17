import {readFileSync} from 'node:fs'
const literal=s=>'"'+Array.from(Buffer.from(s),b=>'\\'+b.toString(8).padStart(3,'0')).join('')+'"'
export function native(ir) {
  const lines=[readFileSync(new URL('runtime.c',import.meta.url),'utf8'),
    ...(ir.stats?['#include "machine.h"']:[]),
    'int tavi_fields(void) { return '+ir.outputs.length+'; }',
    'const char *tavi_prompt(void) { return '+literal(ir.ui.input?ir.ui.input+': ':ir.prompt??'Input: ')+'; }',
    ...Object.entries({title:ir.ui.screen??'Tavi',subtitle:ir.ui.subtitle??'',input:ir.ui.input??ir.prompt??'Type or paste text',sample:ir.ui.sample??'',action:ir.ui.sampleButton??'',clear:ir.ui.clearButton??''})
      .map(([key,value])=>'const char *tavi_ui_'+key+'(void) { return '+literal(value)+'; }'),
    'int tavi_is_text(int i) { static const int fields[] = {'+ir.outputs.map(o=>Number(o.ref.type==='string')).concat(0).join(',')+'}; return fields[i]; }',
    'int tavi_widget(int i) { static const int fields[] = {'+ir.outputs.map(o=>o.widget==='meter'?1:o.widget==='progress'?2:o.widget==='bar'?3:0).concat(0).join(',')+'}; return fields[i]; }',
    'const char *tavi_label(int i) {',
    '  static const char *names[] = {'+ir.outputs.map(o=>literal(o.label)).concat('0').join(', ')+'};',
    '  return i>=0 && i<tavi_fields()?names[i]:"";','}',
    'void tavi_eval(const uint8_t *p, size_t n, double *out) {']
  for (const r of ir.code) {
    if(r.type!=='number') continue
    const expr = r.op==='stat'?'machine.'+r.v:r.op==='num'?String(r.v):r.op==='size'?'n':
      r.op==='count'?'count(p,n,'+r.v+')':
      r.args.length===2?'v'+r.args[0].id+' '+r.op+' v'+r.args[1].id:r.op+'(p,n)'
    lines.push('  const double v'+r.id+' = '+expr+';')
  }
  ir.outputs.forEach((o,j)=>lines.push('  out['+j+'] = '+(o.ref.type==='string'?'0':'v'+o.ref.id)+';'))
  return lines.join('\n')+'\n}\n'
}
