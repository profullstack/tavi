for(const button of document.querySelectorAll('[data-copy]')){
  button.onclick=async()=>{
    const block=document.getElementById(button.dataset.copy)
    try{
      await navigator.clipboard.writeText(block.textContent)
      button.textContent='Copied'
    }catch{
      const range=document.createRange()
      range.selectNodeContents(block)
      const selection=getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      button.textContent='Selected'
    }
    setTimeout(()=>button.textContent='Copy',1800)
  }
}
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
    $('.editor output').textContent=ir.outputs.map((o,i)=>(o.label?o.label+' ':'')+(o.ref.type==='string'?$('.editor input').value:nums[i])).join('  ·  ')||'Add a print statement to display your input.'
  }catch(e){$('.editor output').textContent=e.message}
}
$('#run').onclick=execute
execute()
$('#runtest').onclick=async()=>{
  $('#runtest').disabled=true
  $('#localresult').textContent='Checking both implementations…'
  try{
    const {deviceBenchmark}=await import('./device.mjs')
    const r=await deviceBenchmark()
    $('#localresult').textContent='Tavi Wasm '+r.wasm.toFixed(3)+' ms  ·  JavaScript '+r.js.toFixed(3)+' ms  ·  Outputs match'
  }catch(e){$('#localresult').textContent=e.message}
  finally{$('#runtest').disabled=false}
}
$('#runfetch').onclick=async()=>{
  $('#runfetch').disabled=true
  $('#fetchresult').textContent='Asking NicheDB…'
  try{
    const response=await fetch('https://nichedb.dev/api/v1/collections')
    if(!response.ok)throw Error('NicheDB answered '+response.status)
    const {collections}=await response.json()
    const largest=collections.sort((a,b)=>b.items-a.items).slice(0,5)
    $('#fetchresult').textContent=largest.map(({name,items})=>name.padEnd(20)+' '+items.toLocaleString('en-US')).join('\n')
  }catch(e){$('#fetchresult').textContent=e instanceof TypeError?'This browser could not reach nichedb.dev. Try tavi run fetch.ts in a terminal.':e.message}
  finally{$('#runfetch').disabled=false}
}
const [scans,cli]=await Promise.all(['results.json','cli-results.json'].map(async p=>(await fetch('./'+p)).json()))
const descriptions={
  unicode:'About 1 MiB of multilingual UTF-8 text. Count words, code points, line feeds and bytes.',
  startup:'A 35-byte note. Launch a process, read input, compute four text statistics and print them.',
  logs:'7.92 MiB of tab-separated logs. Count records by line feed, tabs, alert markers and bytes.',
  binary:'4 MiB of seeded random bytes. Count byte values 0, 127 and 255 and report the total size.',
  count:'Count line feeds in an 8 MiB ASCII buffer.',
  words:'Count whitespace-delimited words in an 8 MiB ASCII buffer.'
}
const runtimeNames=['Node.js','Bun','Deno']
let current='unicode'
let focused=new URLSearchParams(location.search).get('compare')==='js'
function show(task){
  current=task
  $('#all-runtimes').setAttribute('aria-pressed',String(!focused))
  $('#js-runtimes').setAttribute('aria-pressed',String(focused))
  const full=Object.hasOwn(cli.cases,task)
  const data=full?cli:scans
  const samples=full?cli.cases[task].samples:scans.samples[task]
  const times={}
  for(const [name,list] of Object.entries(samples)){
    if(focused&&name!=='Tavi'&&!runtimeNames.includes(name))continue
    const a=[...list].sort((a,b)=>a-b)
    const mid=Math.floor(a.length/2)
    times[name]=(a[mid]+a[a.length-1-mid])/2
  }
  const ratio=k=>times[k]/times.Tavi
  const value=k=>full?times[k]/1e6:scans.bytes/times[k]
  const format=k=>ratio(k).toFixed(2)+'×'
  const rank=1+Object.values(times).filter(t=>t<times.Tavi).length
  $('#summary').textContent=descriptions[task]+' Tavi ranked '+rank+' of '+Object.keys(times).length+(focused?' in this view.':' and reached '+format('C')+' the speed of C and '+format('Tuned C')+' the speed of tuned C.')
  const versions=data.versions
  $('#runtime-versions').textContent='Same JavaScript source on Node.js '+versions.node+', Bun '+versions.bun+' and Deno '+versions.deno.split(' ')[1]+'.'
  $('#legend').textContent=(full?'Lower times are better.':'Higher throughput is better.')+' The bar shows relative speed. A Tavi ratio above 1 means Tavi ran faster. Ratios use unrounded medians.'
  $('#method').textContent=data.cpu+' · '+data.platform+'. One logical CPU. '+(full?
    'Each sample includes launching a fresh process, stdin, computation, stdout and exit. We ran two warmup rounds and 15 measured rounds in shuffled order, checking every output. Startup includes runtime and JIT overhead for managed languages. Compilation was separate. Tavi uses a small static Linux runtime, a 64 KiB input buffer and fused AVX-512 counters. C and C++ use the reference buffered reader and system runtime. Tuned C uses optimized counters in separate passes. This compares complete tools, including their linking and input strategies. Rust validates UTF-8 for text.':
    'Each result uses '+scans.rounds*scans.per_round+' scans across '+scans.rounds+' processes after '+scans.warmups+' warmups each. This test excludes I/O, process launch and compilation. Tuned C uses vector instructions and population counts. Python allocates a list when splitting words.')+' C, C++ and Tavi use GCC with -O3 -march=native. Rust uses opt-level=3 with the native CPU target.'
  for(const t of Object.keys(descriptions))$('#'+t).setAttribute('aria-pressed',String(t===task))
  const table=$('#table')
  table.innerHTML='<div class="entry head"><span>Runtime</span><span>Speed</span><span>'+(full?'Time (ms)':'GB/s')+'</span><span>Tavi ratio</span></div>'
  const best=Math.min(...Object.values(times))
  for(const k of Object.keys(times).sort((a,b)=>times[a]-times[b])){
    const row=document.createElement('div')
    row.className='entry'+(k==='Tavi'?' tavi':'')
    for(const label of [k,'',value(k).toFixed(full?3:2),k==='Tavi'?'—':format(k)]){
      const span=document.createElement('span')
      span.textContent=label
      if(!label){
        span.className='track'
        const bar=document.createElement('i')
        bar.style.width=100*best/times[k]+'%'
        span.append(bar)
      }
      row.append(span)
    }
    table.append(row)
  }
}
for(const task of Object.keys(descriptions))$('#'+task).onclick=()=>show(task)
function focusRuntimes(enabled){
  focused=enabled
  const url=new URL(location.href)
  if(enabled)url.searchParams.set('compare','js')
  else url.searchParams.delete('compare')
  url.hash='bench'
  history.replaceState(history.state,'',url)
  show(current)
}
$('#all-runtimes').onclick=()=>focusRuntimes(false)
$('#js-runtimes').onclick=()=>focusRuntimes(true)
show(current)
