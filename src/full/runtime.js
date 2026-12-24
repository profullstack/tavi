// The runtime of a full-language Tavi program. It knows nothing about the engine under it:
// host-node, host-quickjs and host-web each pass in the same small set of functions.
let host=null
// What a run writes to, and the services provide() put in place. A host with async-local storage keeps
// one per call, so an API server can evaluate two requests at once.
const base={sink:null,input:null,services:{},reads:0}
let current=base
export const setHost=h=>{host=h}
export const getHost=()=>host
export const context=()=>host?.store?.()??current
export function within(ctx,fn){
  if(host?.scope)return host.scope(ctx,fn)
  const previous=current
  current=ctx
  const restore=()=>{current=previous}
  let result
  try{result=fn()}catch(e){restore();throw e}
  if(typeof result?.then==='function')return result.then(v=>{restore();return v},e=>{restore();throw e})
  restore()
  return result
}

// Numbers print as C's %.15g does, so a program prints the same text from the kernel and from here.
export function number(v){
  if(Number.isNaN(v))return 'nan'
  if(!Number.isFinite(v))return v<0?'-inf':'inf'
  if(v===0)return Object.is(v,-0)?'-0':'0'
  const [mantissa,e]=v.toExponential(14).split('e'),exp=Number(e)
  if(exp<-4||exp>=15)return mantissa.replace(/\.?0+$/,'')+'e'+(exp<0?'-':'+')+String(Math.abs(exp)).padStart(2,'0')
  const fixed=v.toFixed(14-exp)
  return fixed.includes('.')?fixed.replace(/\.?0+$/,''):fixed
}
export function show(value){
  if(typeof value==='number')return number(value)
  if(typeof value==='boolean')return value?'1':'0'
  if(typeof value==='string')return value
  if(value instanceof Element)return html(value)
  if(value instanceof Error)return String(value)
  if(value&&typeof value==='object')return JSON.stringify(value,(k,v)=>typeof v==='bigint'?String(v):v)
  return String(value)
}
function emit(output){
  const ctx=context()
  if(ctx.sink)ctx.sink(output)
  else host.write(lines(output))
}
const blocks='▁▂▃▄▅▆▇█'
function lines(o){
  if(o.node)return ''
  if(o.chart){
    const {title,labels,values}=o.chart,top=Math.max(...values,0),low=Math.min(...values,0)
    return title+'\n'+values.map(v=>blocks[Math.max(0,Math.min(7,Math.round((v-low)/((top-low)||1)*7)))]).join('')+'\n'+
      values.map((v,i)=>(labels[i]?labels[i]+' ':'')+number(v)).join('  ')+'\n'
  }
  return (o.label?o.label+': ':'')+show(o.value)+'\n'
}
export function print(...args){
  const label=args.length>1?String(args[0]):'',rest=args.length>1?args.slice(1):args
  const value=rest.length===1?rest[0]:rest.map(show).join(' ')
  // A list of numbers prints one line per item, as it does in the kernel.
  if(Array.isArray(value)&&value.length&&value.every(v=>typeof v==='number'))
    return value.forEach((v,i)=>emit({label:(label||'Item')+'['+i+']',value:v}))
  emit({label,value})
}

// Input. The first readText() of a command takes the arguments, the pipe or one typed line.
const decode=bytes=>new TextDecoder().decode(bytes)
let pending=new Uint8Array(0),ended=false
function pull(){
  if(ended)return false
  const chunk=host.read()
  if(!chunk||!chunk.length){ended=true;return false}
  const next=new Uint8Array(pending.length+chunk.length)
  next.set(pending);next.set(chunk,pending.length)
  pending=next
  return true
}
function rest(){
  const parts=[pending]
  let size=pending.length
  while(!ended){
    const chunk=host.read()
    if(!chunk||!chunk.length)ended=true
    else{parts.push(chunk);size+=chunk.length}
  }
  const out=new Uint8Array(size)
  let at=0
  for(const p of parts){out.set(p,at);at+=p.length}
  pending=new Uint8Array(0)
  return out
}
function line(){
  let from=0
  for(;;){
    const at=pending.indexOf(10,from)
    if(at>=0){
      const text=decode(pending.subarray(0,at)).replace(/\r$/,'')
      pending=pending.slice(at+1)
      return text
    }
    from=pending.length
    if(!pull()){
      if(!pending.length)return null
      const text=decode(pending)
      pending=new Uint8Array(0)
      return text
    }
  }
}
let whole
export async function readText(prompt='Input: '){
  const ctx=context()
  if(ctx.input!==null)return ctx.input
  if(host.terminal?.()){host.error(prompt);return line()??''}
  return whole??=decode(rest())
}
export async function readBytes(){
  const ctx=context()
  return ctx.input!==null?new TextEncoder().encode(ctx.input):rest()
}
// One line at a time, null at the end. For programs that read a file or a conversation.
export async function readLine(prompt=''){
  const ctx=context()
  if(ctx.input!==null){
    ctx.lines??=ctx.input?ctx.input.replace(/\n$/,'').split(/\r?\n/):[]
    return ctx.lines[ctx.reads]===undefined?null:ctx.lines[ctx.reads++]
  }
  if(prompt&&host.terminal?.())host.error(prompt)
  return line()
}
export const args=()=>[...host?.args??[]]
export function exit(code=0){
  if(!host?.exit)throw Error('exit() works in a command, not in an app or a server')
  host.exit(code)
}
let ui={}
export const setUI=value=>{ui=value??{}}
export async function readArgs(prompt='Input: '){
  const ctx=context()
  if(ctx.input!==null)return ctx.input
  const given=host.args??[]
  if(!given.length)return readText(prompt)
  const usage=()=>'Usage: program [--] [TEXT ...]\n       program --file PATH | --input TEXT\n'+(ui.sampleButton?'  --sample   '+ui.sampleButton+'\n':'')
  const [flag]=given
  if(flag==='--help'||flag==='-h'){host.write(usage());return exit(0)}
  if(flag==='--sample'&&ui.sampleButton)return ui.sample
  if((flag==='--file'||flag==='-f'||flag==='--input-file')&&given.length===2)return given[1]==='-'?readText(prompt):decode(host.readFile(given[1]))
  if(flag==='--input'&&given.length===2)return given[1]
  if(flag==='--')return given.slice(1).join(' ')
  if(flag.startsWith('-')){host.error(usage());return exit(2)}
  return given.join(' ')
}

// Interface calls from the "ui", "mcp" and "charts" packages.
export const textInput=label=>readArgs(label+': ')
export const metric=(label,value)=>emit({label:String(label),value})
export function progressBar(label,value,max){
  if(!(max>0))throw RangeError('Use a positive maximum for '+label)
  emit({label:String(label),value:value/max*100,bar:true})
}
export const tool=(name,description,value)=>emit({label:String(name),value,tool:true,description})
export function chart(kind,title,data){
  const named=!Array.isArray(data)
  const values=(named?Object.values(data):data).map(Number)
  if(!values.length)throw RangeError('Provide at least one chart point for '+title)
  emit({chart:{kind,title:String(title),labels:named?Object.keys(data):[],values}})
}

// HTML. Elements are plain values: build them in loops, keep them in arrays, return them from functions.
const empty=new Set('area base br col embed hr img input link meta source track wbr'.split(' '))
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export class Element{
  constructor(tag,attrs,children){this.tag=tag;this.attrs=attrs;this.children=children}
}
export class Markup{constructor(text){this.text=text}}
export const element=tag=>(...parts)=>{
  const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&!(v instanceof Element)&&!(v instanceof Markup)
  const attrs=plain(parts[0])?parts.shift():{}
  for(const key of Object.keys(attrs))if(!/^[a-zA-Z_:][\w:.-]*$/.test(key))throw TypeError('Invalid attribute '+key)
  const children=parts.flat(Infinity).filter(v=>v!==null&&v!==undefined&&v!==false&&v!==true)
  if(empty.has(tag)&&children.length)throw TypeError(tag+' cannot have children')
  return new Element(tag,attrs,children)
}
export function html(node){
  if(node instanceof Markup)return node.text
  if(!(node instanceof Element))return escape(show(node))
  let out='<'+node.tag
  for(const [key,value] of Object.entries(node.attrs)){
    if(value===false||value===null||value===undefined||typeof value==='function')continue
    out+=value===true?' '+key:' '+key+'="'+escape(value)+'"'
  }
  out+='>'
  if(empty.has(node.tag))return out
  if(node.tag==='script'||node.tag==='style'){
    const text=node.children.map(String).join('')
    if(text.toLowerCase().includes('</'+node.tag))throw Error('Unexpected closing '+node.tag+' tag')
    return out+text+'</'+node.tag+'>'
  }
  return out+node.children.map(html).join('')+'</'+node.tag+'>'
}
// A statement that is only an element puts it on the page.
export function __show(value){
  if(value instanceof Element||value instanceof Markup)emit({node:value})
  else if(Array.isArray(value))value.forEach(__show)
  return value
}
export const __html=text=>__show(new Markup(text))

// Values that outlive one evaluation of a screen. Assigning .value evaluates the program again.
const states=new Map()
let changed=()=>{}
export const onChange=fn=>{changed=fn}
export function state(name,initial){
  if(typeof name!=='string'||!name)throw TypeError('Name each state, such as state("count", 0)')
  if(!states.has(name)){
    let value=typeof initial==='function'?initial():initial
    states.set(name,{get value(){return value},set value(next){if(Object.is(next,value))return;value=next;changed()}})
  }
  return states.get(name)
}

// Evaluate a program once on some input and return what it printed.
export async function evaluate(main,input=''){
  const outputs=[]
  await within({sink:o=>outputs.push(o),input,services:{...context().services},reads:0},main)
  return outputs
}
// A program that writes its own html() element is the whole document, as it is in the kernel.
export const page=(shell,outputs)=>outputs[0]?.node?.tag==='html'?'<!doctype html>'+outputs.map(o=>html(o.node)).join('')+'\n':shell.replace('<!--tavi-content-->',()=>outputs.map(o=>o.node?html(o.node):o.chart?'':'<p>'+escape((o.label?o.label+': ':'')+show(o.value))+'</p>').join(''))

// type Month = number where self >= 1 && self <= 12
export class RefinementError extends RangeError{
  constructor(name,rule,value){
    super(show(value)+' is not a valid '+name+' ('+rule+')')
    this.name='RefinementError'
  }
}
export function __refine(name,rule,test,parent){
  const is=value=>(!parent||parent.is(value))&&!!test(value)
  return Object.freeze({
    is,
    check(value){
      parent?.check(value)
      if(!test(value))throw new RefinementError(name,rule,value)
      return value
    },
    rule,typeName:name
  })
}

// Text and byte helpers the kernel has as methods. Names JavaScript already defines are left alone.
const space=c=>c===32||(c>=9&&c<=13)
const extend=(proto,methods)=>{
  for(const [key,value] of Object.entries(methods))
    if(!(key in proto))Object.defineProperty(proto,key,{value,writable:true,configurable:true,enumerable:false})
}
extend(String.prototype,{
  words(){
    let n=0,gap=true
    for(let i=0;i<this.length;i++){const s=space(this.charCodeAt(i));if(gap&&!s)n++;gap=s}
    return n
  },
  bytes(){return new TextEncoder().encode(String(this))},
  chars(){let n=0;for(const _ of String(this))n++;return n}
})
extend(Uint8Array.prototype,{
  count(byte){
    const b=typeof byte==='string'?new TextEncoder().encode(byte)[0]:byte
    let n=0
    for(let i=0;i<this.length;i++)if(this[i]===b)n++
    return n
  },
  text(){return decode(this)}
})
export const installMethods=lib=>extend(Array.prototype,Object.fromEntries(Object.entries(lib).map(([k,f])=>[k,function(...rest){return f(this,...rest)}])))
// .length inside a kernel package: characters for text, as the kernel counts them.
export const __length=v=>typeof v==='string'?v.chars():v.length
