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
for(const m of modules){
  const card=child($('catalog'),'article')
  card.id=m.name
  const head=child(card,'div','','row')
  child(child(head,'h2'),'a',m.name).href='#'+m.name
  child(head,'small','v'+m.version)
  child(card,'p',m.description)
  const tags=child(card,'div','','exports')
  for(const f of m.exports)child(tags,'code',f)
  const details=child(card,'details')
  child(details,'summary','Example and source')
  child(details,'pre',m.example.trim())
  child(details,'pre',m.source.trim())
  child(details,'a','View .tavi source').href='/modules/'+m.name+'.tavi'
  if(m.name==='cli'||m.name==='mcp'){
    const guide=child(card,'details')
    child(guide,'summary','Create a starter project')
    child(guide,'pre',m.name==='cli'?'tavi new cli my-cli\ntavi run my-cli/main.tavi -- Hello Tavi\ntavi build my-cli/main.tavi':'tavi new mcp my-tools\ntavi mcp my-tools/main.tavi --list\ntavi mcp my-tools/main.tavi --call count_words --input "Hello Tavi"')
    child(guide,'p',m.name==='cli'?'Run the compiled program with ./out/app --help.':'Your generated mcp.json contains the local stdio client configuration.')
  }
  if(m.name==='c0mpute'||m.name==='ui'){
    const guide=child(card,'details')
    const cloud=m.name==='c0mpute'
    child(guide,'summary',cloud?'Read the network from Tavi':'Create a shared screen')
    child(guide,'pre',cloud?'tavi new c0mpute fleet\ncd fleet\ntavi -m c0mpute nodes --run main.tavi':'tavi new app my-app\ncd my-app\ntavi sync\ntavi -m http-server 0 --directory apps/pwa')
    child(guide,'p',cloud?'Try --from sample.json before --run for offline data. Public reads use curl. Account commands use your installed c0mpute CLI and may incur charges.':'Run one input, sample and clear actions, live metrics and progress bars. Edit packages/shared/main.tavi and run tavi sync to refresh generated files.')
    child(guide,'a','Browse starter kits').href='#starters'
  }
  if(m.name==='ui'||m.name==='c0mpute')child(card,'p','Requires Tavi 0.2.4+. If your CLI cannot find this package, run tavi upgrade.')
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
  child(actions,'a','Try in Playground','primary').href='/playground?package='+m.name
  rows.push({card,text:[m.name,m.description,...m.exports].join(' ').toLowerCase()})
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
