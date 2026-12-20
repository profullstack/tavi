import {modules} from './modules.mjs'
const $=id=>document.getElementById(id)
const rows=[]
function child(parent,tag,text='',className=''){
  const e=document.createElement(tag)
  e.textContent=text
  if(className)e.className=className
  parent.append(e)
  return e
}
// Generate both sides of the example from the same program as tavi new app.
function uiGuide(card,m){
  child(card,'a','Add a native chart →').href='#charts'
  const forms=child(card,'div','','actions form-links')
  child(forms,'a','Build a form','primary').href='/playground?package=form'
  child(forms,'a','Try workshop signup').href='/forms/'
  child(forms,'a','HTML controls').href='/docs#forms'
  child(forms,'a','Form starter ZIP').href='/starters/form.zip'
  const example=child(card,'details')
  child(example,'summary','Show form source · Tavi 0.2.7+')
  child(example,'pre',m.form.trim())
  child(example,'a','Download form.tavi').href='/examples/form.tavi'
  const pair=child(card,'div','','ui-pair')
  const code=child(pair,'div','','ui-code')
  const header=child(code,'div','','row')
  child(header,'span','main.tavi')
  const copy=child(header,'button','Copy code')
  const source=child(code,'pre')
  const raw=m.example.trim()
  for(const part of raw.split(/("(?:[^"\\]|\\.)*"|\b(?:import|from|await|const)\b|\b\d+\b)/g)){
    if(!part)continue
    if(/^"/.test(part))child(source,'span',part,'string')
    else if(/^(import|from|await|const|\d+)$/.test(part))child(source,'span',part,'keyword')
    else source.append(part)
  }
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(raw+'\n')
      copy.textContent='Copied'
    }catch{
      const range=document.createRange()
      range.selectNodeContents(source)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      copy.textContent='Selected'
    }
    setTimeout(()=>copy.textContent='Copy code',1700)
  }
  const panel=child(pair,'div','','ui-preview')
  child(panel,'div','Live preview','kicker')
  renderDraft(panel,m).catch(()=>{
    panel.replaceChildren()
    child(panel,'p','The preview needs WebAssembly. You can still copy the code or run it locally.')
    child(panel,'a','Open Draft').href='/starter/'
  })
  const links=child(card,'div','','actions')
  child(links,'a','Edit in Playground','primary').href='/playground?package=ui'
  child(links,'a','Download main.tavi').href='/examples/ui.tavi'
  links.lastChild.download='main.tavi'
  child(links,'a','UI reference').href='/docs#ui-controls'
  child(links,'a','Open Draft').href='/starter/'
  const steps=child(card,'div','','ui-steps')
  const explain=child(steps,'div')
  child(explain,'h3','How the screen works')
  child(explain,'p','screen sets the heading. textInput reads one field. Each edit recalculates the metrics and progress bar. Try a sample fills the field and Clear empties it.')
  child(explain,'p','Type Hello Tavi for 2 words, 10 characters and 5% of the goal. Change 200 to 100 in the code to double the percentage. Update the label too.')
  const run=child(steps,'div')
  child(run,'h3','Run the starter')
  child(run,'pre','tavi new app my-app\ncd my-app\ntavi -m http-server 0 --directory apps/pwa')
  child(run,'p','Open the printed URL. Stop with Ctrl+C. Edit packages/shared/main.tavi and run tavi sync to refresh all nine targets.')
  const details=child(card,'details')
  child(details,'summary','Run main.tavi on its own')
  child(details,'p','Save the download as main.tavi. A native run requires a C11 compiler. The CLI prints 5 for 5%.')
  child(details,'pre','tavi run main.tavi -- Hello Tavi\ntavi run main.tavi -- --sample\ntavi web main.tavi &&\ntavi -m http-server 0 -d out/web')
  child(details,'p','The six controls are built into Tavi. The module source also defines percentUsed(value, maximum) for calculating a number without a bar.')
  child(details,'a','View the helper source').href='/modules/ui.tavi'
}
async function renderDraft(panel,m){
  const [{compile},{wasm}]=await Promise.all([import('./compiler.mjs'),import('./wasm.mjs')])
  const ir=compile(m.example),ui=ir.ui
  const {instance:{exports:app}}=await WebAssembly.instantiate(wasm(ir))
  child(panel,'h3',ui.screen)
  child(panel,'p',ui.subtitle)
  child(panel,'label',ui.input).htmlFor='draft-text'
  const input=child(panel,'textarea')
  input.id='draft-text'
  input.rows=2
  input.value=m.input
  const actions=child(panel,'div','','actions')
  const sample=child(actions,'button',ui.sampleButton)
  const clear=child(actions,'button',ui.clearButton)
  const metrics=child(panel,'div','','ui-metrics')
  metrics.setAttribute('aria-live','polite')
  const fields=ir.outputs.map(o=>{
    const block=child(metrics,'div')
    child(block,'span',o.label)
    const number=child(block,'strong')
    let bar
    if(o.widget==='bar'){
      block.className='ui-goal'
      bar=child(block,'progress')
      bar.max=100
      bar.setAttribute('aria-label',o.label)
    }
    return {bar,number}
  })
  function update(){
    const data=new TextEncoder().encode(input.value)
    const extra=1024+data.byteLength-app.memory.buffer.byteLength
    if(extra>0)app.memory.grow(Math.ceil(extra/65536))
    new Uint8Array(app.memory.buffer,1024,data.length).set(data)
    app.evaluate(data.length)
    const values=new Float64Array(app.memory.buffer,0,fields.length)
    fields.forEach(({bar,number},i)=>{
      number.textContent=values[i].toLocaleString(undefined,{maximumFractionDigits:2})+(bar?'%':'')
      if(bar)bar.value=values[i]
    })
  }
  function replace(text){input.value=text;update();input.focus()}
  sample.onclick=()=>replace(ui.sample)
  clear.onclick=()=>replace('')
  input.oninput=update
  update()
}
// Each package carries the benchmark of its example. The card opens the full results.
const ms=v=>(v<10?v.toFixed(2):v<100?v.toFixed(1):Math.round(v))+' ms'
const kib=v=>Math.round(v/1024)+' KiB'
const dialog=child(document.body,'dialog')
dialog.setAttribute('aria-labelledby','bench-title')
dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
function showBenchmark(m){
  const b=m.benchmark
  dialog.replaceChildren()
  const head=child(dialog,'div','','row')
  child(head,'h2',m.name+' benchmark').id='bench-title'
  child(head,'small','v'+b.version)
  child(dialog,'p','Measured through the package example. '+(b.outputs_verified?b.outputs_verified+' printed values matched before timing.':'It draws its output, so it ran successfully before timing.'))
  const table=child(dialog,'table')
  const top=child(child(table,'thead'),'tr')
  for(const text of ['Step','Median','Fastest','Spread'])child(top,'th',text)
  const body=child(table,'tbody')
  for(const [label,row] of [['Check',b.check_ms],['Build',b.build_ms],['Run',b.run_ms]]){
    const tr=child(body,'tr')
    child(tr,'td',label)
    child(tr,'td',ms(row.median))
    child(tr,'td',ms(row.fastest))
    child(tr,'td',(row.spread*100).toFixed(1)+'%')
  }
  const facts=child(dialog,'dl')
  for(const [label,value] of [
    ['Startup floor',ms(b.floor_ms)+' for an empty C program'],
    ['Fastest run over floor',ms(Math.max(0,b.run_ms.fastest-b.floor_ms))],
    ['Executable',kib(b.executable_bytes)+' ('+b.executable_bytes.toLocaleString('en-US')+' bytes)'],
    ['WebAssembly',b.wasm_bytes==null?'Native only':b.wasm_bytes.toLocaleString('en-US')+' bytes'],
    ['Example size',b.tokens+' tokens'],
    ['Exports',m.exports.length+' functions'],
    ['Rounds',b.rounds+' fresh processes per step, after 2 warmups'],
    ['Measured',b.measured+' with '+b.tavi],
    ['Machine',b.cpu+', '+b.cpus+' CPUs, load '+b.load]
  ]){
    child(facts,'dt',label)
    child(facts,'dd',value)
  }
  if(b.load>b.cpus/2)child(dialog,'p','The machine was busy during this run. Treat small differences as noise.','status')
  child(dialog,'pre','python3 bench/modules/run.py')
  const close=child(child(dialog,'div','','row'),'button','Close')
  close.type='button'
  close.onclick=()=>dialog.close()
  dialog.showModal()
}
for(const m of modules){
  const card=child($('catalog'),'article')
  card.id=m.name
  const head=child(card,'div','','row')
  child(child(head,'h2'),'a',m.name).href='#'+m.name
  child(head,'small','v'+m.version)
  child(card,'p',m.description)
  const tags=child(card,'div','','exports')
  for(const f of m.exports.filter(name=>!m.elements?.includes(name)))child(tags,'code',f)
  if(m.name==='stl'){
    child(card,'p','Bundled in Tavi 0.2.9. Run tavi upgrade to update an older installation.')
    child(card,'a','Read the STL guide').href='/docs#stl'
  }
  if(m.name==='charts'){
    const links=child(card,'div','','actions')
    child(links,'a','Live dashboard','primary').href='/charts/'
    child(links,'a','Chart reference').href='/docs#charts'
    child(links,'a','Starter ZIP').href='/starters/charts.zip'
    child(card,'pre',m.example.trim())
    child(card,'p','Bundled in Tavi 0.2.8. Use "charts" or "@profullstack/charts". Literal arrays and named values work on all nine targets.')
    child(card,'pre','tavi new charts my-charts\ncd my-charts\ntavi -m http-server 0 -d apps/pwa')
    child(card,'a','Plot live text statistics').href='/playground?package=chart-input'
  }
  else if(m.name==='ui')uiGuide(card,m)
  else{
    const details=child(card,'details')
    child(details,'summary','Example and source')
    child(details,'pre',m.example.trim())
    child(details,'pre',m.source.trim())
    child(details,'a','View .tavi source').href='/modules/'+m.name+'.tavi'
  }
  if(m.name==='cli'||m.name==='mcp'){
    const guide=child(card,'details')
    child(guide,'summary','Create a starter project')
    child(guide,'pre',m.name==='cli'?'tavi new cli my-cli\ntavi run my-cli/main.tavi -- Hello Tavi\ntavi build my-cli/main.tavi':'tavi new mcp my-tools\ntavi mcp my-tools/main.tavi --list\ntavi mcp my-tools/main.tavi --call count_words --input "Hello Tavi"')
    child(guide,'p',m.name==='cli'?'Run the compiled program with ./out/app --help.':'Your generated mcp.json contains the local stdio client configuration.')
  }
  if(m.name==='c0mpute'){
    const guide=child(card,'details')
    child(guide,'summary','Read the network from Tavi')
    child(guide,'pre','tavi new c0mpute fleet\ncd fleet\ntavi -m c0mpute nodes --run main.tavi')
    child(guide,'p','Try --from sample.json before --run for offline data. Public reads use curl. Account commands use your installed c0mpute CLI and may incur charges.')
    child(guide,'a','Browse starter kits').href='#starters'
  }
  if(m.name==='ui')child(card,'p','Use Tavi 0.2.7+ for HTML. Run tavi upgrade and then tavi install ui to update an older project pin.')
  if(m.name==='c0mpute')child(card,'p','Requires Tavi 0.2.4+. If your CLI cannot find this package, run tavi upgrade.')
  if(m.name==='hqtui'){
    const stats=child(card,'details')
    stats.open=true
    child(stats,'summary','Watch live machine stats')
    child(stats,'pre','tavi upgrade\ntavi -m hqtui stats')
    child(stats,'p','Tavi 0.2.5+ on Linux or macOS with a C11 compiler. Press q to quit. Add --once for one reading, or save and customize the source.')
    child(stats,'pre','tavi -m hqtui stats --source > machine.tavi\ntavi build machine.tavi\n./out/app --interval 0.5')
    const guide=child(card,'details')
    child(guide,'summary','Run the native dashboard')
    child(guide,'pre','tavi install hqtui\ntavi -m hqtui')
    child(guide,'p','Enter a headline at the prompt. Save the example as main.tavi and use tavi build main.tavi for a standalone terminal binary. Requires a C11 compiler.')
    child(guide,'a','HQTUI documentation').href='https://hqtui.com/docs'
  }
  if(m.name==='x402-gateway'){
    const guide=child(card,'details')
    child(guide,'summary','Serve a local 402 offer')
    child(guide,'pre','tavi install @profullstack/x402-gateway\ntavi -m http-server --x402-preview')
    child(guide,'p','Tavi 0.2.6+ includes a demo at the printed URL. No project required. To serve your own app, stop the demo with Ctrl+C and replace main.tavi with your filename.')
    child(guide,'pre','tavi web main.tavi &&\ntavi -m http-server -d out/web --x402-preview')
    child(guide,'p','Try /crawl?days=7 at the printed address. Preview rejects payments. Playground calculates a quote. Live settlement requires --x402 and server credentials. See README.md in the release for configuration.')
  }
  if(m.benchmark){
    const b=m.benchmark
    const open=child(card,'button','','bench')
    open.type='button'
    open.setAttribute('aria-haspopup','dialog')
    open.setAttribute('aria-label','Benchmark results for '+m.name)
    child(open,'b','Benchmark')
    for(const [label,value] of [['Check',ms(b.check_ms.median)],['Run',ms(b.run_ms.median)],['Binary',kib(b.executable_bytes)]])
      child(child(open,'span',value),'i',label)
    open.onclick=()=>showBenchmark(m)
  }
  const actions=child(card,'div','','row')
  const cmd='tavi install '+m.name
  const copy=child(actions,'button',cmd,'copy')
  copy.title='Copy install command'
  copy.setAttribute('aria-label','Copy '+cmd)
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(cmd)
      copy.textContent='Copied'
      setTimeout(()=>copy.textContent=cmd,1300)
    }catch{
      const range=document.createRange()
      range.selectNodeContents(copy)
      const selection=getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    }
  }
  if(m.name==='ui')child(actions,'a','Download all nine projects').href='/starters/app.zip'
  else child(actions,'a','Try in Playground','primary').href='/playground?package='+m.name
  rows.push({card,text:[m.name,m.description,...m.exports,...(m.inputTypes||[])].join(' ').toLowerCase()})
}
function filter(){
  const terms=$('search').value.trim().toLowerCase().split(/\s+/)
  let count=0
  for(const row of rows){
    row.card.hidden=!terms.every(word=>row.text.includes(word))
    if(!row.card.hidden)count++
  }
  $('count').textContent=count+' of '+rows.length+' packages'
  $('empty').hidden=count!==0
}
$('search').oninput=filter
filter()
if(rows.some(row=>row.card.id===location.hash.slice(1)))$(location.hash.slice(1)).scrollIntoView()
