// What a QuickJS program expects from a browser or Node and QuickJS does not have. io gives write(fd, text) and,
// where the host has them in C, encode and decode. Otherwise UTF-8 is done here in JavaScript.
import * as os from 'qjs:os'
export function install(io){
  globalThis.setTimeout??=(fn,ms=0,...a)=>os.setTimeout(()=>fn(...a),ms)
  globalThis.clearTimeout??=id=>{if(id!==undefined&&id!==null)os.clearTimeout(id)}
  globalThis.setInterval??=(fn,ms=0,...a)=>{const t={};const tick=()=>{t.id=os.setTimeout(()=>{tick();fn(...a)},ms)};tick();return t}
  globalThis.clearInterval??=t=>{if(t)os.clearTimeout(t.id)}
  globalThis.queueMicrotask??=fn=>Promise.resolve().then(fn)
  const say=(fd,parts)=>io.write(fd,parts.map(p=>typeof p==='string'?p:p instanceof Error?p+'\n'+(p.stack??''):p&&typeof p==='object'?JSON.stringify(p):String(p)).join(' ')+'\n')
  globalThis.console={log:(...a)=>say(1,a),info:(...a)=>say(1,a),debug:(...a)=>say(1,a),error:(...a)=>say(2,a),warn:(...a)=>say(2,a)}
  const encode=io.encode??utf8Encode,decode=io.decode??utf8Decode
  globalThis.TextEncoder??=class{encode(s=''){return encode(String(s))}}
  globalThis.TextDecoder??=class{decode(b=new Uint8Array()){return decode(b instanceof ArrayBuffer?new Uint8Array(b):new Uint8Array(b.buffer,b.byteOffset,b.byteLength))}}
  if(!globalThis.AbortController){
    class Signal{
      aborted=false;reason=undefined;onabort=null;#on=new Map()
      addEventListener(type,fn,o){if(type==='abort')this.#on.set(fn,!!o?.once)}
      removeEventListener(type,fn){this.#on.delete(fn)}
      throwIfAborted(){if(this.aborted)throw this.reason}
      fire(reason){
        if(this.aborted)return
        this.aborted=true;this.reason=reason??new Error('This operation was aborted')
        const event={type:'abort',target:this}
        this.onabort?.(event)
        for(const [fn] of [...this.#on]){this.#on.delete(fn);fn(event)}
      }
    }
    globalThis.AbortController=class{signal=new Signal();abort(reason){this.signal.fire(reason)}}
  }
}
function utf8Encode(s){
  const out=[]
  for(const ch of s){
    let c=ch.codePointAt(0)
    if(c>=0xd800&&c<=0xdfff)c=0xfffd
    if(c<0x80)out.push(c)
    else if(c<0x800)out.push(0xc0|c>>6,0x80|c&63)
    else if(c<0x10000)out.push(0xe0|c>>12,0x80|c>>6&63,0x80|c&63)
    else out.push(0xf0|c>>18,0x80|c>>12&63,0x80|c>>6&63,0x80|c&63)
  }
  return new Uint8Array(out)
}
// Invalid sequences become U+FFFD, as TextDecoder does. A leading byte order mark is dropped.
function utf8Decode(b){
  let s='',i=b[0]===0xef&&b[1]===0xbb&&b[2]===0xbf?3:0
  const parts=[]
  while(i<b.length){
    const c=b[i]
    let n=c<0x80?0:c>=0xc2&&c<0xe0?1:c>=0xe0&&c<0xf0?2:c>=0xf0&&c<0xf5?3:-1,code=n===0?c:n===1?c&31:n===2?c&15:c&7
    if(n<0){s+='\ufffd';i++;continue}
    let ok=i+n<b.length+0&&i+n<=b.length-1+1
    for(let k=1;k<=n;k++){const d=b[i+k];if(d===undefined||(d&0xc0)!==0x80){ok=false;break};code=code<<6|d&63}
    if(!ok||(n===2&&(code<0x800||code>=0xd800&&code<=0xdfff))||(n===3&&(code<0x10000||code>0x10ffff))){s+='\ufffd';i++;continue}
    s+=String.fromCodePoint(code);i+=n+1
    if(s.length>8192){parts.push(s);s=''}
  }
  parts.push(s)
  return parts.join('')
}
