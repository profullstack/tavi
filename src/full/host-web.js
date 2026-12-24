// The host in a browser, a native app's web view or an extension popup.
import {setHost,setUI,onChange,evaluate,show,Element,Markup,html} from './runtime.js'
const special={value:1,checked:1,selected:1,open:1}
function create(node){
  if(node instanceof Markup){const t=document.createElement('template');t.innerHTML=node.text;return [...t.content.childNodes]}
  if(!(node instanceof Element))return [document.createTextNode(show(node))]
  const el=document.createElement(node.tag)
  el.append(...node.children.flatMap(create))
  attributes(el,node.attrs)
  return [el]
}
function attributes(el,attrs){
  el.__on??={}
  const names=new Set()
  for(const [key,value] of Object.entries(attrs)){
    if(typeof value==='function'){
      const type=key.replace(/^on/i,'').toLowerCase()
      if(!(type in el.__on))el.addEventListener(type,e=>el.__on[type]?.(e))
      el.__on[type]=value
      names.add('on:'+type)
      continue
    }
    if(special[key]&&key in el&&el[key]!==(typeof el[key]==='boolean'?!!value:String(value??'')))el[key]=typeof el[key]==='boolean'?!!value:String(value??'')
    if(value===false||value===null||value===undefined)continue
    names.add(key.toLowerCase())
    const text=value===true?'':String(value)
    if(el.getAttribute(key)!==text)el.setAttribute(key,text)
  }
  for(const type of Object.keys(el.__on))if(!names.has('on:'+type))el.__on[type]=null
  for(const {name} of [...el.attributes])if(!names.has(name))el.removeAttribute(name)
}
// Change the page to match, keeping elements (and the caret in them) where the tags line up.
function match(parent,nodes){
  const old=[...parent.childNodes]
  let i=0
  for(const node of nodes){
    const at=old[i]
    if(node instanceof Element&&at?.__on&&at.localName===node.tag.toLowerCase()){
      match(at,node.children)
      attributes(at,node.attrs)
      i++
    }else if(!(node instanceof Element)&&!(node instanceof Markup)&&at?.nodeType===3){
      const text=show(node)
      if(at.data!==text)at.data=text
      i++
    }else{
      const fresh=create(node)
      if(at&&fresh.length)at.replaceWith(...fresh)
      else parent.append(...fresh)
      i+=fresh.length?1:0
    }
  }
  for(const rest of old.slice(i))rest.remove()
}
export function mount(main,config,mountCharts){
  setHost({kind:'web',args:[]})
  const ui=config.ui??{},$=s=>document.querySelector(s)
  setUI(ui)
  let running=false,again=false,input=$('#input'),plots
  const screen=config.page?$('#tavi-content'):$('section')
  const problem=e=>{
    console.error(e)
    const box=$('#status')??screen.appendChild(document.createElement('p'))
    box.textContent=e?.message??String(e)
  }
  // A program that writes its own html() element: its head joins this page's once, its body is the content.
  let headed=false
  const unwrap=node=>{
    if(!(node instanceof Element)||node.tag!=='html')return [node]
    return node.children.flatMap(part=>{
      if(!(part instanceof Element)||!['head','body'].includes(part.tag))return [part]
      if(part.tag==='body')return part.children
      if(!headed)for(const item of part.children)if(item instanceof Element&&item.tag==='title')document.title=item.children.map(show).join('');else document.head.append(...create(item))
      headed=true
      return []
    })
  }
  function draw(outputs){
    if(config.page)return match(screen,outputs.flatMap(o=>o.node?unwrap(o.node):[new Element('p',{},[(o.label?o.label+': ':'')+show(o.value)])]))
    const cards=outputs.filter(o=>!o.chart).map(o=>o.node?new Element('article',{class:'bar'},[o.node]):o.bar
      ?new Element('article',{class:'bar'},[o.label,new Element('strong',{},[Number.isFinite(o.value)?o.value.toLocaleString(undefined,{maximumFractionDigits:2})+'%':show(o.value)]),new Element('progress',{max:'100',value:String(Math.max(0,Math.min(100,Number(o.value)||0))),'aria-label':o.label},[])])
      :new Element('article',{},[o.label||'Result',new Element('strong',{},[typeof o.value==='number'&&Number.isFinite(o.value)?o.value.toLocaleString(undefined,{maximumFractionDigits:6}):show(o.value)])]))
    plots?.destroy();plots=null
    match(screen,cards)
    const charts=outputs.filter(o=>o.chart).map(o=>o.chart)
    if(charts.length&&mountCharts){plots=mountCharts(screen,charts);plots.draw([])}
  }
  async function render(){
    if(running){again=true;return}
    running=true
    try{do{again=false;draw(await evaluate(main,input?.value??''))}while(again);if(!config.page)$('#status').textContent='Ready'}
    catch(e){problem(e)}
    finally{running=false}
    if(again)render()
  }
  onChange(()=>queueMicrotask(render))
  if(!config.page){
    document.title=$('#title').textContent=ui.screen||config.title
    $('#subtitle').textContent=ui.subtitle||''
    $('#prompt').textContent=ui.input||config.prompt||'Type or paste text'
    const replace=text=>{input.value=text;render();input.focus()}
    $('#clear').textContent=ui.clearButton||'Clear'
    $('#clear').hidden=!!ui.input&&!ui.clearButton
    $('#clear').onclick=()=>replace('')
    if(ui.sampleButton){$('#sample').hidden=false;$('#sample').textContent=ui.sampleButton;$('#sample').onclick=()=>replace(ui.sample)}
    if(!config.input)$('#controls').hidden=input.hidden=true
    input.oninput=render
  }
  render()
  if('serviceWorker' in navigator&&location.protocol.startsWith('http')&&config.offline)navigator.serviceWorker.register('./sw.js').catch(()=>{})
}
export {html}
