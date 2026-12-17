const $=selector=>document.querySelector(selector)
const query=$('#query'),results=$('#results'),menu=$('#menu'),contents=$('#contents')
const sections=[...document.querySelectorAll('main section')]
const topics=[]
for(const section of sections){
  let current
  for(const element of section.children){
    if(element.matches('h2,h3')){
      const title=element.textContent
      const id=element.id||section.id
      current={title,id,body:[]}
      topics.push(current)
      const link=document.createElement('a')
      link.href='#'+id
      link.textContent=title
      element.replaceChildren(link)
    }else current.body.push(element.textContent.replace(/\s+/g,' ').trim())
  }
}
function showMenu(open){
  contents.classList.toggle('open',open)
  menu.setAttribute('aria-expanded',String(open))
}
function dismiss(){
  showMenu(false)
  results.hidden=true
}
menu.onclick=()=>{
  results.hidden=true
  showMenu(!contents.classList.contains('open'))
}
contents.onclick=dismiss
results.onclick=()=>{query.value='';dismiss();query.blur()}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('aside'))dismiss()})
document.addEventListener('focusin',e=>{if(!e.target.closest('aside'))dismiss()})
function find(){
  showMenu(false)
  const text=query.value.trim().toLowerCase()
  results.replaceChildren()
  results.hidden=!text
  if(!text)return
  const words=text.split(/\s+/)
  const hits=[]
  for(const topic of topics){
    const title=topic.title.toLowerCase()
    const body=topic.body.join(' ')
    const index=[title,topic.id,body].join(' ').toLowerCase()
    if(!words.every(word=>index.includes(word)))continue
    const score=(title.includes(text)?10:0)+words.filter(w=>title.includes(w)).length
    hits.push({...topic,score})
  }
  for(const hit of hits.sort((a,b)=>b.score-a.score).slice(0,10)){
    const a=document.createElement('a'),line=document.createElement('small')
    a.href='#'+hit.id
    a.textContent=hit.title
    const detail=hit.body.find(s=>s.toLowerCase().includes(words[0]))||hit.body[0]||''
    const start=Math.max(0,detail.toLowerCase().indexOf(words[0])-24)
    line.textContent=(start?'…':'')+detail.slice(start,start+94)+(detail.length>start+94?'…':'')
    a.append(line)
    results.append(a)
  }
  if(!hits.length){
    const empty=document.createElement('p')
    empty.textContent='No matches. Try “port”, “ui” or “stats”.'
    results.append(empty)
  }
}
query.addEventListener('input',find)
query.addEventListener('focus',find)
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!e.target.matches('input,textarea')){
    e.preventDefault()
    query.focus()
    query.select()
  }
  if(e.key==='Escape'){
    if(!results.hidden){query.focus();query.value=''}
    else if(contents.classList.contains('open'))menu.focus()
    dismiss()
  }
  if(results.hidden)return
  if(e.target===query&&e.key==='Enter'){e.preventDefault();results.querySelector('a')?.click()}
  if(e.key==='ArrowDown'&&e.target.closest('.finder')){
    e.preventDefault()
    ;(e.target===query?results.querySelector('a'):e.target.nextElementSibling)?.focus()
  }
  if(e.key==='ArrowUp'&&results.contains(e.target)){
    e.preventDefault()
    ;(e.target.previousElementSibling||query).focus()
  }
})
const links=[...contents.querySelectorAll('a')]
let active,scheduled=false
function update(){
  scheduled=false
  const top=menu.offsetWidth?114:55
  const index=window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-2
    ? sections.length-1:Math.max(0,sections.findLastIndex(s=>s.getBoundingClientRect().top<=top))
  if(active===links[index])return
  active?.removeAttribute('aria-current')
  active=links[index]
  active.setAttribute('aria-current','location')
  if(!menu.offsetWidth){
    const r=active.getBoundingClientRect(),c=contents.getBoundingClientRect()
    if(r.bottom>c.bottom)contents.scrollTop+=r.bottom-c.bottom+16
    else if(r.top<c.top)contents.scrollTop+=r.top-c.top-28
  }
}
function schedule(){
  if(!scheduled){scheduled=true;requestAnimationFrame(update)}
}
document.addEventListener('scroll',schedule,{passive:true})
window.addEventListener('resize',schedule)
for(const pre of document.querySelectorAll('pre')){
  const box=document.createElement('div'),bar=document.createElement('div'),copy=document.createElement('button')
  box.className='block'
  bar.className='bar'
  bar.textContent=pre.dataset.label
  copy.type='button'
  copy.textContent='Copy'
  copy.setAttribute('aria-label','Copy '+pre.dataset.label)
  copy.setAttribute('aria-live','polite')
  let timer
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(pre.textContent)
      copy.textContent='Copied'
    }catch{
      const range=document.createRange()
      range.selectNodeContents(pre)
      const selection=window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      copy.textContent='Selected'
    }
    clearTimeout(timer)
    timer=setTimeout(()=>copy.textContent='Copy',1800)
  }
  bar.append(copy)
  pre.before(box)
  box.append(bar,pre)
}
document.documentElement.classList.add('enhanced')
schedule()
async function demo(){
  const [{compile},{wasm}]=await Promise.all([import('./compiler.mjs'),import('./wasm.mjs')])
  const program=compile($('#hello').textContent)
  const {instance:{exports:app}}=await WebAssembly.instantiate(wasm(program))
  const input=$('#demo')
  function render(){
    const bytes=new TextEncoder().encode(input.value)
    new Uint8Array(app.memory.buffer,1024).set(bytes)
    app.evaluate(bytes.length)
    const numbers=new Float64Array(app.memory.buffer,0,program.outputs.length)
    $('.sandbox output').textContent=program.outputs.map((o,i)=>o.label+' '+numbers[i]).join(' · ')
  }
  input.oninput=render
  render()
  $('.sandbox').hidden=false
}
demo().catch(()=>{$('.sandbox').hidden=true}).finally(()=>{
  if(location.hash&&window.scrollY===0)document.getElementById(location.hash.slice(1))?.scrollIntoView()
  schedule()
})
