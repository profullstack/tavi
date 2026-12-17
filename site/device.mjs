import {compile} from './compiler.mjs'
import {wasm} from './wasm.mjs'
export async function deviceBenchmark(){
  const data=new TextEncoder().encode('Tavi café 東京 🚀\tcheck 123\n'.repeat(8192))
  const mod=wasm(compile('const s = await readText() print(s.words()) print(s.length) print(s.bytes().count(10))'))
  const app=new WebAssembly.Instance(new WebAssembly.Module(mod)).exports
  app.memory.grow(Math.ceil((1024+data.length)/65536)-1)
  new Uint8Array(app.memory.buffer,1024).set(data)
  const out=new Float64Array(app.memory.buffer,0,3)
  function tavi(){app.evaluate(data.length);return [out[0],out[1],out[2]]}
  function js(){
    let words=0,chars=0,lf=0,prev=true
    for(let i=0;i<data.length;i++){
      const v=data[i],space=v===32||(v>=9&&v<=13)
      words+=Number(prev&&!space);prev=space;chars+=Number((v&192)!==128);lf+=Number(v===10)
    }
    return [words,chars,lf]
  }
  const expected=[8192*6,8192*Array.from('Tavi café 東京 🚀\tcheck 123\n').length,8192].join(',')
  const times={Tavi:[],JavaScript:[]}
  for(let i=0;i<16;i++){
    const pair=[['Tavi',tavi],['JavaScript',js]]
    if(i%2)pair.reverse()
    for(const [name,fn] of pair){
      const start=performance.now()
      const result=fn()
      const dt=performance.now()-start
      if(result.join(',')!==expected)throw Error('Output mismatch. No timing published.')
      if(i>=5)times[name].push(dt)
    }
    await new Promise(r=>setTimeout(r,0))
  }
  const median=a=>a.sort((a,b)=>a-b)[5]
  return {bytes:data.length,wasm:median(times.Tavi),js:median(times.JavaScript)}
}
