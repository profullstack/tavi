import {compile} from './compiler.mjs'
import {wasm} from './wasm.mjs'
const $=s=>document.querySelector(s)
async function execute(){
  try{
    const source=$('textarea').value
    if(source.length>4096)throw Error('Try a shorter example (4096 characters maximum).')
    const ir=compile(source)
    const {instance:{exports:app}}=await WebAssembly.instantiate(wasm(ir))
    const data=new TextEncoder().encode($('.editor input').value)
    if(data.length+1024>65536)app.memory.grow(Math.ceil(data.length/65536))
    new Uint8Array(app.memory.buffer,1024).set(data)
    app.evaluate(data.length)
    const nums=new Float64Array(app.memory.buffer,0,ir.outputs.length)
    $('.editor output').textContent=ir.outputs.map((o,i)=>o.label+' '+nums[i]).join('  ·  ')
  }catch(e){$('.editor output').textContent=e.message}
}
$('#run').onclick=execute
execute()
const data=await (await fetch('./results.json')).json()
$('#method').textContent=data.cpu+' · '+data.platform+' · 8 MiB of repeated ASCII text, warm cache, one logical CPU. C, C++ and Tavi use GCC 14.2 with -O3 -march=native. Rust uses opt-level=3 and target-cpu=native.'
function show(task){
  const speed={}
  for(const [key,list] of Object.entries(data.samples[task])){
    const a=[...list].sort((a,b)=>a-b)
    speed[key]=data.bytes/a[Math.floor(a.length/2)]
  }
  const ratio=k=>(speed.Tavi/speed[k]).toFixed(2)+'×'
  $('#summary').textContent='Tavi reached '+ratio('C')+' the throughput of the straightforward C loop and '+ratio('Tuned C')+' that of tuned C. The 1.59× target was met against the first implementation only.'
  for(const t of ['count','words'])$('#'+t).setAttribute('aria-pressed',String(t===task))
  const table=$('#table')
  table.innerHTML='<div class="entry head"><span>Implementation</span><span>Throughput</span><span>GB/s</span><span>Tavi ratio</span></div>'
  for(const [k,v] of Object.entries(speed).sort((a,b)=>b[1]-a[1])){
    const row=document.createElement('div')
    row.className='entry'+(k==='Tavi'?' tavi':'')
    for(const text of [k,'',v.toFixed(2),k==='Tavi'?'—':ratio(k)]){
      const span=document.createElement('span')
      span.textContent=text
      if(!text){
        span.className='track'
        const bar=document.createElement('div')
        bar.className='bar'
        bar.style.width=100*v/Math.max(...Object.values(speed))+'%'
        span.append(bar)
      }
      row.append(span)
    }
    table.append(row)
  }
}
for(const task of ['count','words'])$('#'+task).onclick=()=>show(task)
show('count')
