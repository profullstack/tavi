import {fused,stream} from './reductions.mjs'
import {readFileSync} from 'node:fs'
const literal=s=>'"'+Array.from(Buffer.from(s),b=>'\\'+b.toString(8).padStart(3,'0')).join('')+'"'
function chartCode(ir){
  const kinds=['line','area','bar','scatter','pie','donut','sparkline']
  const charts=ir.ui.charts||[]
  const lines=['int tavi_values(void){return '+ir.outputs.length+';}',
    'int tavi_has_input(void){return '+Number(!!ir.input)+';}']
  if(!charts.length)return [...lines,'int tavi_charts(void){return 0;}',
    'int tavi_chart_size(int i){return 0;} int tavi_chart_type(int i){return 0;}',
    'const char *tavi_chart_title(int i){return "";} const char *tavi_chart_label(int i,int j){return "";}',
    'void tavi_chart_layout(int i,const double *values,double *buf){}']
  lines.push('typedef struct{int slot;double number;} TaviPoint;',
    'typedef struct{int kind,n;const char *title;const char *const *labels;const TaviPoint *points;} TaviSeries;')
  const entries=charts.map(({kind,title,labels,values},i)=>{
    if(labels.length)lines.push('static const char *const labels'+i+'[]={'+labels.map(literal).join(',')+'};')
    const points=values.map(v=>typeof v==='number'?'{-1,'+v.toExponential()+'}':'{'+v.slot+',0}')
    lines.push('static const TaviPoint points'+i+'[]={'+points.join(',\n')+'};')
    return '{'+[kinds.indexOf(kind),values.length,literal(title),labels.length?'labels'+i:'NULL','points'+i].join(',')+'}'
  })
  lines.push('static const TaviSeries tavi_series[]={'+entries.join(',\n')+'};',
    readFileSync(new URL('chart.c',import.meta.url),'utf8'))
  return lines
}
export function native(ir) {
  let offset=0
  const offsets=ir.outputs.map(o=>{const pos=offset; offset+=Buffer.byteLength(o.label)+1; return pos})
  const lines=[readFileSync(new URL('runtime.c',import.meta.url),'utf8'),
    ...(ir.stats?['#include "machine.h"']:[]),
    'const char *tavi_html(void) { return '+literal(ir.ui.page||'')+'; }',
    ...chartCode(ir),
    'int tavi_fields(void) { return '+ir.outputs.filter(o=>!o.chart).length+'; }',
    'const char *tavi_prompt(void) { return '+literal(ir.ui.input?ir.ui.input+': ':ir.prompt??'Input: ')+'; }',
    ...Object.entries({title:ir.ui.screen??'Tavi',subtitle:ir.ui.subtitle??'',input:ir.ui.input??ir.prompt??'Type or paste text',sample:ir.ui.sample??'',action:ir.ui.sampleButton??'',clear:ir.ui.clearButton??''})
      .map(([key,value])=>'const char *tavi_ui_'+key+'(void) { return '+literal(value)+'; }'),
    'int tavi_is_text(int i) { static const int fields[] = {'+ir.outputs.map(o=>Number(o.ref.type==='string')).concat(0).join(',')+'}; return fields[i]; }',
    'int tavi_widget(int i) { static const int fields[] = {'+ir.outputs.map(o=>o.widget==='meter'?1:o.widget==='progress'?2:o.widget==='bar'?3:0).concat(0).join(',')+'}; return fields[i]; }',
    'const char *tavi_label(int i) {',
    '  static const char names[] = '+literal(ir.outputs.map(o=>o.label).join('\0'))+';',
    '  static const size_t offsets[] = {'+offsets.concat(0).join(', ')+'};',
    '  return i>=0 && i<tavi_fields()?names+offsets[i]:"";','}',
    'void tavi_eval(const uint8_t *p, size_t n, double *out) {']
  const combined=fused(ir)
  if(combined)lines.push(...combined)
  for (const r of ir.code) {
    if(r.type!=='number') continue
    const [a,b,c]=r.args.map(x=>'v'+x.id)
    const expr = r.op==='select'?'('+a+' != 0 && '+a+' == '+a+' ? '+b+' : '+c+')':
      r.op==='%'?'('+a+' - __builtin_trunc('+a+' / '+b+') * '+b+')':
      ['trunc','floor','ceil','abs','sqrt'].includes(r.op)?'__builtin_'+(r.op==='abs'?'fabs':r.op)+'('+a+')':
      r.op==='stat'?'machine.'+r.v:r.op==='num'?(Math.abs(r.v)>Number.MAX_SAFE_INTEGER?r.v.toExponential():String(r.v)):r.op==='size'?'n':
      r.op==='count'?'count(p,n,'+r.v+')':
      r.args.length===2?'v'+r.args[0].id+' '+r.op+' v'+r.args[1].id:r.op+'(p,n)'
    const normal='  const double v'+r.id+' = '+expr+';'
    if(combined&&['words','chars','count'].includes(r.op))
      lines.push('#if defined(__AVX512BW__) && defined(__POPCNT__)','  const double v'+r.id+' = sum'+r.id+';','#else',normal,'#endif')
    else lines.push(normal)
  }
  ir.outputs.forEach((o,j)=>lines.push('  out['+j+'] = '+(o.ref.type==='string'?'0':'v'+o.ref.id)+';'))
  return lines.join('\n')+'\n}\n'+stream(ir)
}
