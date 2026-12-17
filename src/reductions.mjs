// A sum over byte chunks needs only one bit of carry for a word split at a boundary.
// Keep the ordinary buffer path for interactive input, text output and expressions.
export function streamable(ir){
  return !ir.ui.charts && !!ir.input && ir.outputs.length>0 && !ir.cli &&
    ir.outputs.every(o=>['words','chars','count','size'].includes(o.ref.op))
}
export function stream(ir){
  if(!streamable(ir))return ''
  const words=ir.outputs.flatMap((o,i)=>o.ref.op==='words'?[i]:[])
  const lines=['#if defined(TAVI_STREAM) && !defined(_WIN32)',
    '#ifdef TAVI_FILTER','extern long tavi_filter_read(uint8_t *,size_t);',
    '#else','#include <errno.h>','#include <unistd.h>','#endif',
    'int tavi_stream(double *out) {',
    '  uint8_t buf[65536];',
    '  double part['+ir.outputs.length+'];',
    '  size_t sum['+ir.outputs.length+']={0};']
  if(words.length)lines.push('  int carry=0;')
  lines.push('  for(;;){','#ifdef TAVI_FILTER','    long got=tavi_filter_read(buf,sizeof buf);',
    '    if(got<0)return -1;','#else','    ssize_t got=read(0,buf,sizeof buf);',
    '    if(got<0){ if(errno==EINTR)continue; return -1; }','#endif',
    '    if(!got)break;',
    '    tavi_eval(buf,(size_t)got,part);')
  if(words.length){
    lines.push('    if(carry && !space(buf[0])) {',...words.map(i=>'      part['+i+']--;'),
      '    }','    carry=!space(buf[got-1]);')
  }
  lines.push('    for(int i=0;i<'+ir.outputs.length+';i++)sum[i]+=(size_t)part[i];',
    '  }','  for(int i=0;i<'+ir.outputs.length+';i++)out[i]=(double)sum[i];',
    '  return 0;', '}', '#endif')
  return lines.join('\n')+'\n'
}

// Combine up to eight distinct byte reductions in one pass. All lanes in a
// block use the same load. The ordinary scalar/vector routines handle tails.
export function fused(ir){
  const refs=ir.code.filter(r=>['count','words','chars'].includes(r.op))
  if(refs.length<2||refs.length>8)return null
  const lines=['#if defined(__AVX512BW__) && defined(__POPCNT__)']
  if(refs.some(r=>r.op==='words'))lines.push('  int previous=1;')
  for(const r of refs)lines.push('  size_t sum'+r.id+'=0;')
  lines.push('  size_t offset=0;','  for(;n-offset>=64;offset+=64){',
    '    __m512i block=_mm512_loadu_si512(p+offset);')
  for(const r of refs){
    const id=r.id
    if(r.op==='words'){
      lines.push('    uint64_t sep'+id+'=separators(block);',
        '    sum'+id+'+=__builtin_popcountll(~sep'+id+' & ((sep'+id+'<<1) | previous));')
    }else if(r.op==='chars'){
      lines.push('    sum'+id+'+=64-__builtin_popcountll(_mm512_cmplt_epi8_mask(block,_mm512_set1_epi8(-64)));')
    }else lines.push('    sum'+id+'+=__builtin_popcountll(_mm512_cmpeq_epi8_mask(block,_mm512_set1_epi8((char)'+r.v+')));')
  }
  const word=refs.find(r=>r.op==='words')
  if(word)lines.push('    previous=sep'+word.id+'>>63;')
  lines.push('  }','  for(;offset<n;offset++){','    int b=p[offset];')
  if(word)lines.push('    int sep=space((uint8_t)b);')
  for(const r of refs)lines.push('    sum'+r.id+'+='+(
    r.op==='words'?'previous & !sep':r.op==='chars'?'(b & 192)!=128':'b=='+r.v)+';')
  if(word)lines.push('    previous=sep;')
  lines.push('  }','#endif')
  return lines
}
