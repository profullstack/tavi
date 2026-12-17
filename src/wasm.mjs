// Direct wasm32 backend. Results occupy bytes 0..511. UTF-8 input starts at 1024.
// Module signature: (inputLength: i32) -> void. No imports or WASI runtime.
function leb(n) {
  const b=[]
  do { b.push((n&127)|(n>127?128:0)); n>>>=7 } while(n)
  return b
}
const section=(tag,data)=>[tag,...leb(data.length),...data]
const name=s=>[s.length,...new TextEncoder().encode(s)]
const get=n=>[32,...leb(n)], set=n=>[33,...leb(n)]
// i32.const takes signed LEB128. Continue the last group when its sign bit is set.
function int(n){
  const b=leb(n)
  if(b.at(-1)&64){ b[b.length-1]|=128; b.push(0) }
  return [65,...b]
}
function constant(n) {
  const b=new DataView(new ArrayBuffer(8))
  b.setFloat64(0,n,true)
  return [68,...new Uint8Array(b.buffer)]
}
export function wasm(ir) {
  const body=[2,4,127,...leb(ir.code.length),124]
  const push=(...parts)=>body.push(...parts.flat())
  const value=r=>get(r.id+5)
  // Local 0 = length, 1 = cursor, 2 = total, 3 = prev separator, 4 = byte
  for(const r of ir.code) {
    if(r.type!=='number') continue
    if(r.op==='num') push(constant(r.v))
    else if(r.op==='size') push(get(0),184)
    else if(r.op==='select'){
      const [p,a,b]=r.args
      push(value(a),value(b),value(p),constant(0),98,value(p),value(p),97,113,27)
    }
    else if(['==','!=','<','>','<=','>='].includes(r.op))
      push(value(r.args[0]),value(r.args[1]),{'==':97,'!=':98,'<':99,'>':100,'<=':101,'>=':102}[r.op],183)
    else if(['abs','ceil','floor','trunc','sqrt'].includes(r.op))
      push(value(r.args[0]),{abs:153,ceil:155,floor:156,trunc:157,sqrt:159}[r.op])
    else if(r.op==='%'){
      const [a,b]=r.args
      push(value(a),value(a),value(b),163,157,value(b),162,161)
    }
    else if(r.args.length===2) push(value(r.args[0]),value(r.args[1]),{'+':160,'-':161,'*':162,'/':163}[r.op])
    else {
      push(int(0),set(1),int(0),set(2),int(1),set(3))
      push(2,64,3,64,get(1),get(0),79,13,1)
      push(get(1),45,0,leb(1024),set(4),get(2))
      if(r.op==='count') push(get(4),int(r.v),70)
      else if(r.op==='chars') push(get(4),int(192),113,int(128),71)
      else if(r.op==='words') {
        push(get(3),get(4),int(32),70,get(4),int(9),107,int(4),77,114,34,3,69,113)
      } else throw Error('Unexpected instruction '+r.op)
      push(106,set(2),get(1),int(1),106,set(1),12,0,11,11,get(2),184)
    }
    push(set(r.id+5))
  }
  ir.outputs.forEach((o,j)=>push(int(0),o.ref.type==='string'?constant(0):value(o.ref),57,3,leb(8*j)))
  push(11)
  const bytes=Uint8Array.from([0,97,115,109,1,0,0,0,
    ...section(1,[1,96,1,127,0]),...section(3,[1,0]),
    ...section(5,[1,0,1]),...section(7,[2,...name('memory'),2,0,...name('evaluate'),0,0]),
    ...section(10,[1,...leb(body.length),...body])])
  new WebAssembly.Module(bytes)
  return bytes
}
