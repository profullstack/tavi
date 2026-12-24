import {modules} from './modules.mjs'
import {compile,htmlPreview} from './compiler.mjs'
import {wasm} from './wasm.mjs'
const $=id=>document.getElementById(id)
const examples=[{name:'Hello Tavi',example:'const text = await readText()\nprint("Words", text.words())\nprint("Characters", text.length)\n',input:'Hello from Tavi!'},{name:'form',example:modules.find(m=>m.name==='ui').form,input:''},{name:'chart-input',example:modules.find(m=>m.name==='charts').live,input:'café 🌍'},...modules]
const choices=$('examples')
const query=new URLSearchParams(location.search)
for(const item of examples)choices.add(new Option(item.name,item.name))
// Links written before a port took its -tavi name still open it.
choices.selectedIndex=Math.max(0,examples.findIndex(m=>m.name===query.get('package')),examples.findIndex(m=>m.name===query.get('package')+'-tavi'))
let plots,revision=0
async function run(){
  const current=++revision
  plots?.destroy()
  plots=null
  document.querySelector('.panel').classList.remove('plot-only')
  try{
    const source=$('source').value
    if(source.length>16384)throw Error('Use up to 16,384 source characters.')
    const ir=compile(source)
    const isPage=!!ir.ui.page
    const panel=document.querySelector('.panel')
    panel.classList.toggle('previewing',isPage)
    panel.querySelector('iframe')?.remove()
    if(isPage){
      const frame=document.createElement('iframe')
      frame.title='Tavi form preview'
      frame.setAttribute('sandbox','allow-scripts allow-forms')
      frame.referrerPolicy='no-referrer'
      frame.srcdoc=htmlPreview(ir.ui)
      panel.append(frame)
      $('status').textContent='Local preview'
      $('output').textContent='Scripts, navigation and network submissions are disabled here.'
      $('output').className=''
      return
    }
    $('input').placeholder=ir.prompt||'Type input here'
    document.querySelector('label[for="input"]').textContent=ir.prompt||'Input'
    if(ir.input&&!ir.outputs.length&&!ir.ui.charts){
      $('status').textContent='No print statement'
      $('output').className=''
      $('output').textContent='Add print('+ir.inputName+(ir.input==='bytes'?'.length':'')+') to display the result.'
      $('input').focus()
      return
    }
    if(ir.input==='string'&&!$('input').value)$('input').focus()
    const data=new TextEncoder().encode($('input').value)
    if(data.length>1048576)throw Error('Use up to 1 MiB of input.')
    const app=new WebAssembly.Instance(new WebAssembly.Module(wasm(ir))).exports
    if(data.length+1024>65536)app.memory.grow(Math.ceil((data.length+1024)/65536)-1)
    new Uint8Array(app.memory.buffer,1024).set(data)
    app.evaluate(data.length)
    const nums=new Float64Array(app.memory.buffer,0,ir.outputs.length)
    $('output').className=''
    if(ir.ui.charts){
      const {mountCharts}=await import('/charts/chart-view.mjs')
      if(current!==revision)return
      panel.classList.toggle('plot-only',!ir.input)
      plots=mountCharts(panel,ir.ui.charts)
      plots.draw(nums)
    }
    $('output').textContent=ir.outputs.filter(o=>!o.chart).map((o,i)=>(o.label?o.label+'  ':'')+(o.ref.type==='string'?$('input').value:Number(nums[i].toPrecision(15))+(o.widget?'%':''))).join('\n')
    $('status').textContent='Ran locally'
  }catch(e){
    document.querySelector('.panel').classList.remove('previewing')
    document.querySelector('.panel iframe')?.remove()
    $('status').textContent='Check code'
    $('output').className='error'
    $('output').textContent=e.message+(e.phase==='parse'?'\n\nThe Playground runs kernel programs. Loops, classes, let and your own modules are part of the full language: save the file and use tavi run.':'')
  }
}
function reset(){
  const item=examples[choices.selectedIndex]
  $('source').value=item.example
  $('input').value=item.input
  run()
}
const drafts=new Map()
let last=choices.selectedIndex
choices.onchange=()=>{
  drafts.set(last,[$('source').value,$('input').value])
  last=choices.selectedIndex
  if(last)query.set('package',examples[last].name)
  else query.delete('package')
  history.replaceState(null,'',location.pathname+(query.size?'?'+query:''))
  if(!drafts.has(last))return reset()
  const [source,input]=drafts.get(last)
  $('source').value=source
  $('input').value=input
  run()
}
$('source').oninput=$('input').oninput=()=>{$('status').textContent='Edited'}
$('reset').onclick=reset
$('run').onclick=run
$('download').onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([$('source').value],{type:'text/plain'}))
  link.download='main.tavi'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();run()}
})
reset()
