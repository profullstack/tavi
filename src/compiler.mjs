import {standardLibrary,methods} from './stl.mjs'
import {modules} from './modules.mjs'
import {renderFooter,descriptor,safeUrl,template as footerTemplate} from './footer.mjs'
import {promoBlockSync} from './promo.mjs'
const voidTags=new Set('area base br col embed hr img input link meta source track wbr'.split(' '))
export function escapeUI(text){
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}
// Serialized into standalone pages. No host bridge, eval or automatic upload.
function previewForms(){
  const reports=new WeakMap()
  function clear(e){reports.get(Element.prototype.closest.call(e.target,'form'))?.remove()}
  for(const name of ['input','change','reset'])document.addEventListener(name,clear)
  document.addEventListener('submit',event=>{
    const form=event.target
    if(Element.prototype.hasAttribute.call(form,'action')||event.submitter?.hasAttribute('formaction')||Element.prototype.getAttribute.call(form,'method')?.toLowerCase()==='dialog')return
    event.preventDefault()
    const result=Object.create(null)
    const secret=new Set(Array.from(document.querySelectorAll('input[type=password]'),x=>x.name))
    const data=new FormData(form)
    if(event.submitter?.name)data.append(event.submitter.name,event.submitter.value)
    for(const [key,value] of data){
      const item=secret.has(key)?'[redacted]':typeof value==='string'?value:value.name
      result[key]=Object.prototype.hasOwnProperty.call(result,key)?[].concat(result[key],item):item
    }
    reports.get(form)?.remove()
    const report=document.createElement('pre')
    report.setAttribute('role','status')
    report.setAttribute('data-tavi-result','')
    report.textContent=JSON.stringify(result,null,2)
    Element.prototype.after.call(form,report)
    reports.set(form,report)
    report.scrollIntoView({block:'nearest'})
  })
}
const htmlCSS=[
 '*{box-sizing:border-box}body{margin:0;background:#f5f7ef;color:#172920;font:16px/1.55 system-ui,sans-serif}',
 '.tavi-page{max-width:740px;margin:auto;padding:clamp(16px,5vw,44px)}h1{font-size:clamp(28px,6vw,44px);line-height:1.1;letter-spacing:-.05em;margin:0 0 .3em}p{color:#435d50;margin:0 0 20px}',
 'form{display:grid;gap:16px}fieldset{margin:0;min-width:0;border:1px solid #cad7c8;background:white;border-radius:15px;padding:18px;display:grid;gap:14px}legend{font-size:18px;font-weight:700;padding:0 6px}',
 'label{display:block;font-weight:600;font-size:14px}input,select,textarea,button{font:inherit;accent-color:#32633e;color:inherit;max-width:100%}',
 'input:not([type=checkbox],[type=radio],[type=hidden],[type=submit],[type=reset],[type=button],[type=image]),textarea,select{display:block;width:100%;min-height:44px;margin-top:5px;border:1px solid #afc3b0;background:#fafbf8;border-radius:8px;padding:9px;font:400 16px/1.4 system-ui,sans-serif}',
 'input[type=checkbox],input[type=radio]{margin:0 8px 0 0;vertical-align:middle;width:18px;height:18px}button,input[type=submit],input[type=reset]{cursor:pointer;padding:11px 18px;border:1px solid #173527;background:#173527;color:#e6ffa0;font-weight:650;border-radius:10px;margin:4px 8px 4px 0}',
 'button[type=reset],input[type=reset]{background:white;color:#173527;border-color:#b4c7b7}summary{cursor:pointer}summary:focus-visible,:focus-visible{outline:3px solid #609344;outline-offset:3px}pre[data-tavi-result]{white-space:pre-wrap;overflow-wrap:anywhere;padding:16px;background:#152d20;color:#dcfa94;border-radius:12px}'
].join('\n')
// The house stylesheet: @profullstack/css with only the look the page names.
function houseCSS({look,corners}){
  const {styles,upstream}=modules.find(m=>m.name==='css-tavi')
  return '/* '+Object.entries(upstream).map(([name,version])=>name+' '+version).join(', ')+', MIT */'+styles.base+
    (look?'@layer pf.looks{'+styles.looks.filter(([names])=>!names||names.split(' ').includes(look)).map(part=>part[1]).join('')+'}':'')+
    (corners?':root{--pf-corner-shape:'+corners+'}':'')+'pre[data-tavi-result]{white-space:pre-wrap;overflow-wrap:anywhere}'
}
// The house footer is rendered at build time from the template bundled with this release, so the page
// source carries the webring row and loads no template from a CDN.
export function houseFooter(ui){
  return ui.footer?renderFooter(footerTemplate,{...ui.footer,version:'bundled'}):''
}
// In a document the program wrote itself the footer goes last in its body.
function withFooter(html,foot){
  if(!foot)return html
  const at=html.lastIndexOf('</body>')
  if(at>=0)return html.slice(0,at)+foot+html.slice(at)
  const end=html.lastIndexOf('</html>')
  return end>=0?html.slice(0,end)+foot+html.slice(end):html+foot
}
export function htmlPage(ui,nonce=''){
  const title=escapeUI(ui.screen||'Tavi')
  const intro=(ui.screen?'<h1>'+title+'</h1>':'')+(ui.subtitle?'<p>'+escapeUI(ui.subtitle)+'</p>':'')
  // The local preview of a submitted form. A full-language page handles its own events and leaves it out.
  const helper=ui.formPreview===false?'':'<script'+(nonce?' nonce="'+nonce+'"':'')+'>('+previewForms.toString()+')()<'+'/script>'
  const policy=nonce?'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'nonce-'+nonce+'\'; form-action \'none\'; base-uri \'none\'; img-src data:">':''
  const css=ui.css
  const foot=ui.footerHtml??houseFooter(ui)
  // iOS zooms into a field with text under 16px when it is tapped, and stays zoomed. Touch screens get 16px at least.
  const touch='@media (pointer:coarse){input,select,textarea{font-size:max(16px,1em)}}'
  const style='<style>'+(css?houseCSS(css):htmlCSS)+touch+'</style>'
  const look=css?(css.look?' data-look="'+css.look+'"':'')+(css.theme&&css.theme!=='auto'?' data-theme="'+css.theme+'"':'')+(css.input?' data-input="'+css.input+'"':''):''
  if(/^<html[ >]/.test(ui.body)&&!nonce){
    if(!css)return '<!doctype html>'+withFooter(ui.body,foot)
    // The program wrote its own document. Add the look to its html element and the sheet to its head.
    const open=ui.body.indexOf('>')
    const named=new Set([...ui.body.slice(0,open).matchAll(/ ([^\s=>]+)/g)].map(m=>m[1].toLowerCase()))
    const rest=withFooter(ui.body.slice(open+1),foot)
    return '<!doctype html>'+ui.body.slice(0,open)+look.split(/ (?=data-)/).filter(a=>a&&!named.has(a.split('=')[0])).map(a=>' '+a).join('')+'>'+
      (/^<head[ >]/.test(rest)?rest.replace(/^<head[^>]*>/,m=>m+style):'<head>'+style+'</head>'+rest)
  }
  // With the house sheet a page that brings its own main keeps it. Otherwise Tavi supplies the page column.
  const open=!css?'<main class="tavi-page">':ui.ownMain||/^<main[ >]/.test(ui.body)?'':'<main class="container section stack">'
  return '<!doctype html><html lang="en"'+look+'><head><meta charset="utf-8">'+policy+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title>'+
    (nonce?'':'<link rel="manifest" href="./app.webmanifest">')+style+helper+
    '</head><body>'+open+intro+ui.body+(open?'</main>':'')+foot+'</body></html>'
}

// No user code runs on the Playground origin. The child frame has a unique
// origin, no network access and only a nonce for the trusted local helper.
export function htmlPreview(ui){
  const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
  // Links, images and the form of the footer are inert in the preview, like the page's own.
  const clean=html=>{
    const t=document.createElement('template')
    t.innerHTML=html
    for(const el of t.content.querySelectorAll('*')){
      if(['script','meta','object','embed','iframe','base','link','template','svg','math','noscript'].includes(el.localName)){
        el.remove()
        continue
      }
      for(const attr of [...el.attributes]){
        if(/^(on|src|href|target|nonce|action|formaction|formtarget|ping|poster|background|data$)/i.test(attr.name))el.removeAttribute(attr.name)
      }
    }
    return t.innerHTML
  }
  return htmlPage({...ui,body:clean(ui.body),footerHtml:clean(houseFooter(ui))},nonce)
}
// The bundled package a name refers to. The house ports are named NAME-tavi, and the npm name of the
// package they port (footer, @profullstack/footer) is an alias. Other names are left for the registry.
export function packageName(spec){
  if(spec==='lodash')return 'stl'
  const bare=spec.replace(/^@profullstack\//,''),name=bare==='modern-css'||bare==='modern-css-tavi'?'css-tavi':bare
  const has=n=>modules.some(m=>m.name===n)
  return has(name)?name:has(name+'-tavi')?name+'-tavi':name.endsWith('-tavi')&&has(name.slice(0,-5))?name.slice(0,-5):spec
}
// Small recursive-descent parser. The IR holds typed, immutable values.
// No source text is evaluated or spliced into generated identifiers.
function parse(source, pins, library=false, lookup) {
  const tokens = [...source.matchAll(/\s+|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|=>|===?|!==?|<=|>=|&&|\|\||[A-Za-z_]\w*|\d+(?:\.\d+)?|./g)]
    .filter(([s]) => !/^\s|^\/\//.test(s))
  tokens.push(Object.assign(['<end>'], {index:source.length}))
  const functions = new Map(), statements = []
  let i = 0
  const peek = () => tokens[i][0]
  const take = s => peek() === s && (++i > 0)
  function fail(msg, at=i) {
    const lines = source.slice(0,tokens[at].index).split('\n')
    // phase and pos let the full language decide whether this program is one it can compile instead.
    throw Object.assign(Error(lines.length+':'+(lines.at(-1).length+1)+'  '+msg),{phase:fail.phase??'parse',pos:tokens[at]?.index??0})
  }
  function need(s) { if (!take(s)) fail('Expected '+s+', found '+peek()) }
  function name() {
    if (!/^[A-Za-z_]\w*$/.test(peek()) || ['const','function','return','await','async','import','from'].includes(peek())) fail('Expected a name')
    return tokens[i++][0]
  }
  function literal() {
    if (!peek().startsWith('"')) fail('Use a double-quoted string')
    let s
    try { s = JSON.parse(peek()) } catch { fail('Invalid string escape') }
    if (s.includes('\0') || /[\ud800-\udfff]/u.test(s)) fail('Invalid character in string')
    i++
    return s
  }
  function annotation() {
    if (!take(':')) return null
    if (!['string','bytes','number'].includes(peek())) fail('Expected string, bytes or number')
    const type=name()
    if(type==='number'&&take('[')){need(']');return 'number[]'}
    return type
  }
  function list(item) {
    const items = []
    if (!take(')')) {
      do { items.push(item()) } while (take(','))
      need(')')
    }
    return items
  }
  const precedence = new Map([['||',0],['&&',1],...['==','===','!=','!==','<','>','<=','>='].map(k=>[k,2]),['+',3],['-',3],['*',4],['/',4],['%',4]])
  function expr(min=0) {
    const at = i
    let node
    if(take('[')){
      const args=[]
      while(!take(']')){
        args.push(expr())
        if(peek()!==']')need(',')
      }
      node={at,op:'array',args}
    }else if(take('{')){
      const args=[],keys=[]
      while(!take('}')){
        const key=peek().startsWith('"')?literal():name()
        if(keys.includes(key))fail('Duplicate key '+key)
        keys.push(key);need(':');args.push(expr())
        if(peek()!=='}')need(',')
      }
      node={at,op:'record',keys,args}
    }else if(peek().startsWith('"'))node={at,op:'key',v:literal()}
    else if(take('!'))node={at,op:'!',args:[expr(5)]}
    else if(tokens[i+1]?.[0]==='=>'){
      const params=[name()]
      need('=>')
      return {at,op:'lambda',params,args:[expr()]}
    }else if (take('(')){
      const start=i
      if(/^[A-Za-z_]\w*$/.test(peek())){
        const params=[name()]
        while(take(','))params.push(name())
        if(take(')')&&take('=>')){
          if(new Set(params).size!==params.length)fail('Duplicate callback parameter',at)
          return {at,op:'lambda',params,args:[expr()]}
        }
        i=start
      }
      node=expr();need(')')
    }
    else if (take('-')) node = {at,op:'-',args:[{at,op:'num',v:0},expr(5)]}
    else if (/^\d/.test(peek())) {
      const v=Number(tokens[i++][0])
      if (!Number.isFinite(v)) fail('Number too large',at)
      node={at,op:'num',v}
    } else {
      const key = name()
      node = take('(') ? {at,op:'call',key,args:list(()=>expr())} : {at,op:'ref',key}
    }
    while(peek()==='.'||peek()==='['){
      if(take('[')){
        const index=expr();need(']')
        node={at,op:'index',args:[node,index]}
        continue
      }
      need('.')
      const pos=i, key=name()
      if(methods.has(key)){
        need('(')
        node={at:pos,op:'helper',key,args:[node,...list(()=>expr())]}
        continue
      }
      let value
      if (key!=='length') {
        need('(')
        if (key==='count') {
          if (peek().startsWith('"')) {
            const bytes=new TextEncoder().encode(literal())
            if (bytes.length!==1) fail('count needs exactly one UTF-8 byte',pos)
            value=bytes[0]
          } else {
            if (!/^\d+$/.test(peek()) || Number(peek())>255) fail('Use a byte from 0 to 255')
            value=Number(tokens[i++][0])
          }
        }
        need(')')
      }
      node={at:pos,op:'method',key,base:node,value}
    }
    while ((precedence.get(peek())??-1)>=min) {
      const pos=i, op=tokens[i++][0]
      node={at:pos,op,args:[node,expr(precedence.get(op)+1)]}
    }
    return node
  }
  const ui={}
  const features=[]
  // A record of literal values, such as {site: "https://example.com/", since: 2025}.
  const record=()=>{
    need('{')
    const out={}
    while(!take('}')){
      const key=peek().startsWith('"')?literal():name()
      if(Object.hasOwn(out,key))fail('Duplicate '+key)
      need(':')
      if(take('true'))out[key]=true
      else if(take('false'))out[key]=false
      else if(peek().startsWith('"'))out[key]=literal()
      else if(/^\d/.test(peek()))out[key]=Number(tokens[i++][0])
      else fail('Use a string, number or boolean for '+key)
      if(peek()!=='}')need(',')
    }
    return out
  }
  // Parse HTML calls separately from numeric expressions. Only imported tags
  // can create elements. Child text and attribute values are literal data.
  function element(depth=0){
    if(depth>=64)fail('Use at most 64 levels of HTML')
    const tag=name()
    if(!functions.get(tag)?.element)fail('Import '+tag+' from "ui" before using it as an element',i-1)
    need('(')
    let attrs='',body=''
    if(take('{')){
      const seen=new Set()
      while(!take('}')){
        const key=peek().startsWith('"')?literal():name()
        if(!/^[a-zA-Z_:][\w:.-]*$/.test(key))fail('Invalid attribute '+key)
        if(seen.has(key.toLowerCase()))fail('Duplicate attribute '+key)
        seen.add(key.toLowerCase())
        need(':')
        if(take('true'))attrs+=' '+key
        else if(!take('false')){
          let value
          if(peek().startsWith('"'))value=literal()
          else{
            const sign=take('-')?'-':''
            if(!/^\d/.test(peek()))fail('Use a string, number or boolean for '+key)
            value=sign+tokens[i++][0]
          }
          attrs+=' '+key+'="'+escapeUI(value)+'"'
        }
        if(peek()!=='}')need(',')
      }
      if(peek()!==')')need(',')
    }
    const empty=voidTags.has(tag)
    while(!take(')')){
      if(empty)fail(tag+' cannot have children')
      if(peek().startsWith('"')){
        const value=literal()
        if(tag==='script'||tag==='style'){
          if(value.toLowerCase().includes('</'+tag))fail('Unexpected closing '+tag+' tag')
          body+=value
        }else body+=escapeUI(value)
      }else if(/^\d/.test(peek()))body+=tokens[i++][0]
      else body+=element(depth+1)
      if(peek()!==')')need(',')
    }
    if((tag==='script'||tag==='style')&&body.toLowerCase().includes('</'+tag))fail('Unexpected closing '+tag+' tag')
    return '<'+tag+attrs+'>'+(empty?'':body+'</'+tag+'>')
  }
  function parseChart(at){
    const fn=tokens[i++][0]
    need('(')
    const kind=fn==='chart'?literal():fn.replace(/Chart$/,'')
    if(!['line','area','bar','scatter','pie','donut','sparkline'].includes(kind))fail('Unknown chart type '+kind,at)
    if(fn==='chart')need(',')
    const title=literal()
    if(!title.trim())fail('Give the chart a title',at)
    need(',')
    if(!['[','{'].includes(peek())){
      const series=expr();need(')')
      statements.push({at,chart:{kind,title,labels:[],series}})
      return
    }
    const named=take('{'),close=named?'}':']'
    if(!named)need('[')
    const labels=[],nodes=[],seen=new Set()
    while(!take(close)){
      if(named){
        const label=peek().startsWith('"')?literal():name()
        if(!label.trim()||seen.has(label))fail('Use distinct nonempty point labels')
        seen.add(label)
        labels.push(label)
        need(':')
      }
      nodes.push(expr())
      if(nodes.length>4096)fail('Use up to 4096 points per chart',at)
      if(peek()!==close)need(',')
    }
    need(')')
    if(!nodes.length)fail('Provide at least one chart point',at)
    statements.push({at,chart:{kind,title,labels,nodes}})
  }
  function binding() {
    const at=i,key=name(),type=annotation()
    need('=')
    let node
    if (take('await')) {
      const key=name()
      if(key==='textInput'&&functions.get(key)?.package!=='ui')fail('Import textInput from "ui" first',at)
      if(key==='readArgs' && functions.get(key)?.package!=='cli')fail('Import readArgs from "cli" first',at)
      if(!['readText','readBytes','readArgs','textInput'].includes(key))fail('Await readText(), readBytes() or readArgs()',at)
      need('(')
      const prompt=key!=='readBytes'&&peek().startsWith('"')?literal():null
      need(')')
      if(key==='textInput')ui.input=prompt||'Input'
      node={at,op:'input',prompt,cli:key==='readArgs'||key==='textInput',type:key==='readBytes'?'bytes':'string'}
    } else node=expr()
    take(';')
    return {at,key,type,node}
  }
  while (peek()!=='<end>') {
    const at=i
    if (!library && take('import')) {
      need('{')
      const names=[name()]
      while (take(',')) names.push(name())
      need('}'); need('from')
      const requested=literal()
      const spec=packageName(requested)
      const pkg=modules.find(m=>m.name===spec)??lookup?.(spec)
      if(!pkg) fail('Unknown package '+spec+'. Run tavi search to list packages.',at)
      const legacy=spec==="ui" && pins.ui==="0.1.0"
      if(!legacy && pkg.version && Object.hasOwn(pins,spec) && pins[spec]!==pkg.version)
        fail(spec+' is pinned to '+pins[spec]+', bundled version is '+pkg.version,at)
      const exports=parse(pkg.source,{},true).functions
      for(const name of pkg.builtins??[])exports.set(name,{builtin:true})
      for(const key of pkg.elements??[])exports.set(key,{builtin:true,element:true})
      if(spec==='css-tavi')ui.css??={}
      for(const key of names){
        if(legacy && pkg.elements.includes(key))fail('Run tavi install ui to update the 0.1.0 pin for HTML controls',at)
        if(!exports.has(key)) fail(spec+' exports '+pkg.exports.join(', '),at)
        if(functions.has(key)) fail('Duplicate function '+key,at)
        functions.set(key,{...exports.get(key),imported:true,package:spec})
      }
    } else if (take('function')) {
      const key=name()
      if (functions.has(key)) fail('Duplicate function '+key,at)
      need('(')
      const params=list(()=>({key:name(),type:annotation()}))
      if (new Set(params.map(p=>p.key)).size!==params.length) fail('Duplicate parameter',at)
      const type=annotation()
      need('{'); need('return')
      const node=expr()
      take(';'); need('}')
      functions.set(key,{params,type,node})
    } else if (library) fail('Packages may only declare functions')
    else if (take('const')) statements.push(binding())
    else if(functions.get(peek())?.package==='charts'&&functions.get(peek()).builtin)parseChart(at)
    else if(functions.get(peek())?.element){
      ui.body=(ui.body||'')+element()
    }
    else if(functions.get(peek())?.builtin&&modules.find(m=>m.name===functions.get(peek()).package)?.feature){
      // A server feature such as leaderboard({name: "Draft"}, {Words: "Most words"}). It configures the API target.
      const pkg=modules.find(m=>m.name===functions.get(peek()).package),kinds=pkg.feature.settings,call=tokens[i++][0]
      if(features.some(f=>f.name===pkg.name))fail('Only one '+call+' is supported per program',at)
      need('(')
      const options=peek()==='{'?record():{}
      const items=take(',')?record():{}
      need(')')
      for(const [key,value] of Object.entries(options)){
        if(!kinds[key])fail('Unknown '+call+' setting '+key+'. Use '+Object.keys(kinds).join(', '),at)
        if(typeof value!==kinds[key])fail('Use a '+kinds[key]+' for '+key,at)
        if(kinds[key]==='number'&&!(value>0&&value<=1e9))fail('Use a positive number for '+key,at)
      }
      features.push({at,name:pkg.name,options,items})
    }
    else if(functions.get(peek())?.package==='cross-promo-tavi'){
      // promo({site: "https://example.com", audience: "developers"}): links to sister sites, placed where it is called.
      i++
      need('(')
      const options=record()
      need(')')
      const kinds={site:'string',audience:'string',title:'string',limit:'number'},known=modules.find(m=>m.name==='cross-promo-tavi').audiences
      for(const [key,value] of Object.entries(options)){
        if(!kinds[key])fail('Unknown promo setting '+key+'. Use '+Object.keys(kinds).join(', '),at)
        if(typeof value!==kinds[key])fail('Use a '+kinds[key]+' for '+key,at)
      }
      if(!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(options.site||''))fail('Give promo your own address, such as {site: "https://example.com"}',at)
      if(options.audience!==undefined&&!known.includes(options.audience))fail('Unknown audience '+options.audience+'. Use '+known.join(', '),at)
      if(options.limit!==undefined&&!(Number.isInteger(options.limit)&&options.limit>=1&&options.limit<=8))fail('Use a limit from 1 to 8',at)
      // The same site always gets the same picks, so a rebuild does not reshuffle the page. The package labels
      // its links for email. On a page they are labeled web.
      const block=promoBlockSync({...options,seed:options.site})
      if(!block.items.length)fail('No sister site to show for this audience',at)
      ui.body=(ui.body||'')+'<aside class="tavi-promo" aria-label="'+escapeUI(block.title)+'">'+block.html.replaceAll('utm_medium=email','utm_medium=web')+'</aside>'
    }
    else if(functions.get(peek())?.package==='footer-tavi'){
      // siteFooter({site: "https://example.com/", since: 2025}, {Docs: "/docs"}): the house footer, placed after the page content.
      i++
      if(ui.footer)fail('Only one siteFooter is supported per page',at)
      need('(')
      const options=record(),links=take(',')?record():{}
      need(')')
      const kinds={site:'string',name:'string',tagline:'string',since:'number',houseLinks:'boolean',subscribe:'boolean',c0mputeBadge:'boolean'}
      for(const [key,value] of Object.entries(options)){
        if(!kinds[key])fail('Unknown footer setting '+key+'. Use '+Object.keys(kinds).join(', '),at)
        if(typeof value!==kinds[key])fail('Use a '+kinds[key]+' for '+key,at)
      }
      if(!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(options.site||''))fail('Give siteFooter your homepage, such as {site: "https://example.com/"}',at)
      try{descriptor(options)}catch{fail('Give siteFooter your homepage, such as {site: "https://example.com/"}',at)}
      if(options.since!==undefined&&!(Number.isInteger(options.since)&&options.since>=1990&&options.since<=2100))fail('Use a four-digit year for since',at)
      for(const [label,href] of Object.entries(links))
        if(typeof href!=='string'||!href.trim()||!label.trim()||safeUrl(href)===null)fail('Use a web address for the '+label+' link',at)
      ui.footer={...options,links:Object.entries(links).map(([label,href])=>({label,href}))}
    }
    else if(functions.get(peek())?.package==='css-tavi'){
      // look("bento"), theme("dark"), corners("squircle"), inputMode("tv"): page settings, not elements.
      const kind=tokens[i++][0],house=modules.find(m=>m.name==='css-tavi')
      need('(')
      const value=literal()
      need(')')
      const [key,allowed]={look:['look',Object.keys(house.looks)],theme:['theme',house.themes],corners:['corners',house.corners],inputMode:['input',house.inputModes]}[kind]
      if(Object.hasOwn(ui.css,key))fail('Only one '+kind+' is supported per page',at)
      if(!allowed.includes(value))fail('Unknown '+kind+' '+value+'. Use '+allowed.join(', '),at)
      ui.css[key]=value
    }
    else if(functions.get(peek())?.package==='ui' && functions.get(peek()).builtin){
      const kind=tokens[i++][0]
      if(kind==='textInput')fail('Use const text = await textInput("Label")',at)
      need('(')
      const label=literal()
      if(!label.trim())fail('Use a nonempty label',at)
      if(kind==='metric'||kind==='progressBar'){
        need(',')
        let node=expr()
        if(kind==='progressBar'){
          need(',')
          const max=expr()
          if(max.op!=='num'||max.v<=0)fail('Use a positive number literal for the maximum',at)
          node={at,op:'*',args:[{at,op:'/',args:[node,max]},{at,op:'num',v:100}]}
        }
        statements.push({at,label,node,bar:kind==='progressBar'})
      }else{
        if(Object.hasOwn(ui,kind))fail('Only one '+kind+' is supported per screen',at)
        ui[kind]=label
        if(kind==='sampleButton'){need(',');ui.sample=literal()}
        if(kind==='screen'&&take(','))ui.subtitle=literal()
      }
      need(')')
    }
    else if (take('tool')) {
      if(functions.get('tool')?.package!=='mcp')fail('Import tool from "mcp" first',at)
      need('(')
      const label=literal()
      if(!/^[a-zA-Z0-9_.-]{1,64}$/.test(label))fail('Invalid MCP tool name',at)
      if(statements.some(s=>s.tool&&s.label===label))fail('Duplicate MCP tool '+label,at)
      need(',')
      const description=literal()
      if(!description.trim())fail('Describe what the tool does',at)
      need(',')
      statements.push({at,label,description,tool:true,node:expr()})
      need(')')
    }
    else if (take('print')) {
      need('(')
      const label=peek().startsWith('"') ? literal() : ''
      if (label) need(',')
      statements.push({at,label,node:expr()})
      need(')')
    } else fail('Start with import, function, const or print')
    take(';')
  }
  return {functions,statements,fail,ui,features}
}

export function inspectModule(source) {
  const {functions}=parse(source,{},true)
  if(!functions.size) throw Error('A package must export at least one function')
  for(const f of functions.values()){
    const walk=n=>{
      if(n.op==='call')throw Error('Package functions must be self-contained')
      if(n.op==='ref'&&!f.params.some(p=>p.key===n.key))throw Error('Unknown parameter '+n.key)
      if(n.base)walk(n.base)
      n.args?.forEach(walk)
    }
    walk(f.node)
  }
  return [...functions.keys()]
}

export function compile(source,pins={},lookup,allowStats=false) {
  const {functions,statements,fail,ui,features}=parse(source,pins,false,lookup)
  fail.phase='compile'
  const code=[], outputs=[], globals=new Map(), active=new Set()
  let input=null,prompt=null,inputName=null,cli=false
  function add(op,args=[],v=0,type='number') {
    if (code.length>=4096) fail('Program too large')
    const r={id:code.length,op,args,v,type}
    code.push(r)
    return r
  }
  function check(value,type,at) {
    if(type && value.type!==type) fail('Expected '+type+', found '+value.type,at)
    return value
  }
  let stats=false
  let steps=0
  let location=0,work=0
  const stl=standardLibrary({add,fail:msg=>fail(msg,location),check:(a,t)=>check(a,t,location),
    tick:()=>{if(++work>100000)fail('STL expression too large',location)},
    invoke:(fn,args)=>{
      if(fn?.type==='key')return stl.run('get',[args[0],fn])
      if(fn?.type!=='callback')fail('Expected a callback such as x => x * 2',location)
      return fn.run(...args)
    }})
  function lower(n,env,origin) {
    if(++steps>16384) fail('Too many expanded expressions',origin??n.at)
    const {op,key}=n
    const at=origin??n.at
    location=at
    if(op==='lambda')return {type:'callback',run:(...args)=>{
      if(n.params.length>args.length)fail('Too many callback parameters',at)
      const local=new Map(env)
      n.params.forEach((p,i)=>local.set(p,args[i]))
      return lower(n.args[0],local,origin)
    }}
    if(op==='key')return stl.key(n.v)
    if (op==='input') {
      if (input) fail('Read input once and reuse the value',at)
      input=n.type
      prompt=n.prompt
      cli=n.cli
      return add('input',[],0,input)
    }
    if(op==='ref'){
      if(env.has(key))return env.get(key)
      if(functions.has(key))return {type:'callback',run:(...args)=>{
        const f=functions.get(key)
        const count=f.params?.length??(['add','subtract','multiply','divide','gt','lt','eq','gte','lte'].includes(key)?2:1)
        if(count>args.length)fail('Too few callback arguments',at)
        return lower({op:'call',key,at,args:args.slice(0,count).map((value,i)=>({op:'ref',key:i,at}))},new Map(args.map((v,i)=>[i,v])),origin)
      }}
      fail('Unknown name '+key,at)
    }
    if (op==='num') return stl.num(n.v)
    if (op==='method') {
      const base=lower(n.base,env,origin)
      if(key==='length'&&base.items)return stl.run('size',[base])
      if(key==='length'&&base.type==='key')return stl.num([...base.v].length)
      if (key==='length' && ['bytes','string'].includes(base.type)) return add(base.type==='bytes'?'size':'chars',[base])
      if (key==='bytes') return add('bytes',[check(base,'string',at)],0,'bytes')
      if (key==='words') return add('words',[check(base,'string',at)])
      if (key==='count') return add('count',[check(base,'bytes',at)],n.value)
      fail('Unknown property '+key+' on '+base.type,at)
    }
    const args=n.args.map(a=>lower(a,env,origin))
    location=at
    if(op==='array')return stl.list(args)
    if(op==='record')return stl.record(n.keys.map((k,i)=>[k,args[i]]))
    if(op==='index')return stl.run(args[0].fields?'get':'nth',args)
    if(op==='helper')return stl.run(key,args)
    if(op==='!')return stl.binary('==',stl.truth(args[0]),stl.num(0))
    if(op==='&&'||op==='||')return stl.choose(stl.truth(args[0]),op==='&&'?stl.truth(args[1]):stl.num(1),op==='&&'?stl.num(0):stl.truth(args[1]))
    if (op==='call') {
      const f=functions.get(key)
      if(f?.builtin&&f.package==='stl')return stl.run(key,args)
      if(f?.builtin&&f.package==='hqtui'){
        if(!allowStats)fail('Machine statistics require tavi run or tavi build on Linux or macOS',at)
        if(args.length)fail(key+' takes no arguments',at)
        stats=true
        return add('stat',[],key)
      }
      if(f?.builtin)fail(key==='readArgs'||key==='textInput'?'Use await '+key+'() in a const binding':'Use '+key+' as a top-level statement',at)
      if (!f) fail('Unknown function '+key,at)
      if (active.has(key)) fail('Recursive calls are not supported yet',at)
      if (f.params.length!==args.length) fail(key+' expects '+f.params.length+' arguments',at)
      const local=new Map(f.params.map((p,j)=>[p.key,check(args[j],p.type,at)]))
      active.add(key)
      const r=check(lower(f.node,local,f.imported?at:origin),f.type,at)
      active.delete(key)
      return r
    }
    args.forEach(a=>check(a,'number',at))
    return stl.binary(op==='==='?'==':op==='!=='?'!=':op,...args)
  }
  const chartValues=[]
  for (const s of statements) {
    if(s.chart){
      const {kind,title,labels,nodes}=s.chart
      ui.charts??=[]
      if(ui.charts.length>=16)fail('Use up to 16 charts per screen',s.at)
      const series=s.chart.series?stl.fixed(lower(s.chart.series,globals)):null
      if(series&&!series.length)fail('Provide at least one chart point',s.at)
      const values=(series??nodes).map(node=>{
        let v
        if(node.op==='num')v=node.v
        else if(node.op==='-'&&node.args[0].op==='num'&&node.args[0].v===0&&node.args[1].op==='num')v=-node.args[1].v
        else{
          const ref=check(series?node:lower(node,globals),'number',s.at)
          const slot={slot:0}
          chartValues.push({slot,ref,label:title})
          return slot
        }
        if(v<0&&['pie','donut'].includes(kind))fail('Slices cannot be negative',s.at)
        return v
      })
      ui.charts.push({kind,title,labels,values})
      continue
    }
    const r=lower(s.node,globals)
    if ('label' in s) {
      if(r.items&&!s.tool&&!s.bar){
        const items=stl.fixed(r)
        if(!items.length)fail('Print size() for an empty array',s.at)
        items.forEach((ref,i)=>outputs.push({label:(s.label||'Item')+'['+i+']',ref:check(ref,'number',s.at)}))
        continue
      }
      if(!['number','string','bytes'].includes(r.type))fail('Print a numeric result or a fixed numeric array',s.at)
      if(r.type==='bytes')fail('Print a number or text. For bytes, try .length',s.at)
      const fn=s.node.op==='call'&&functions.get(s.node.key)
      const widget=s.bar?'bar':fn?.package==='hqtui'&&!fn.builtin?s.node.key:null
      outputs.push({label:s.label,ref:r,widget,tool:s.tool,description:s.description})
    }
    else {
      if (globals.has(s.key)) fail('Duplicate const '+s.key,s.at)
      if(s.node.op==='input')inputName=s.key
      globals.set(s.key,check(r,s.type,s.at))
    }
  }
  if(ui.footer&&!ui.body)fail('siteFooter needs an HTML page. Add an element from "ui", such as main(h1("Title"))',0)
  if(ui.css&&!ui.body)fail('The css package styles HTML elements. Add one from "ui", such as main(h1("Title"))',0)
  if(ui.body){
    if(statements.length||ui.input||ui.sampleButton||ui.clearButton)fail('Keep HTML elements separate from native input, metrics and print statements',0)
    ui.page=htmlPage(ui)
  }
  for(const {slot,ref,label} of chartValues){
    slot.slot=outputs.length
    outputs.push({label,ref,chart:true})
  }
  if(ui.charts&&(stats||outputs.some(o=>o.tool||o.widget&&o.widget!=='bar')))fail('Keep charts separate from MCP tools and HQTUI dashboards',0)
  if (!ui.body && !ui.charts && !outputs.length && !input) fail('Add a print statement')
  if (outputs.length>64) fail('Use up to 64 results including computed chart points')
  if((ui.sampleButton||ui.clearButton)&&!ui.input)fail('Buttons need a textInput binding')
  if(stats&&(input||outputs.some(o=>o.tool)))fail('Machine dashboards cannot also read input or serve MCP tools')
  // Check each server feature against what the program prints, then hand it to the API target as plain data.
  for(const f of features){
    if(f.name==='leaderboard-tavi'){
      const numeric=outputs.filter(o=>o.label&&o.ref.type==='number'&&!o.chart&&!o.tool)
      if(!numeric.length)fail('A leaderboard ranks printed numbers. Add print("Label", value)',f.at)
      for(const [label,title] of Object.entries(f.items)){
        if(typeof title!=='string'||!title.trim())fail('Give the '+label+' board a title',f.at)
        if(!numeric.some(o=>o.label===label))fail('No printed number is labeled '+label+'. Use '+numeric.map(o=>o.label).join(', '),f.at)
      }
      if(f.options.path!==undefined&&!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(f.options.path))fail('Use a path such as "/leaderboard"',f.at)
      if(f.options.site!==undefined&&!/^https?:\/\/[^\s/]+/.test(f.options.site))fail('Use your homepage for site, such as "https://example.com"',f.at)
      const boards=Object.keys(f.items).length?f.items:Object.fromEntries(numeric.map(o=>[o.label,o.label]))
      f.items=Object.entries(boards).map(([label,title])=>({label,title}))
    }else if(f.name==='auth-system-tavi'){
      if(f.options.path!==undefined&&!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(f.options.path))fail('Use a path such as "/auth"',f.at)
      if(f.options.minLength!==undefined&&!(Number.isInteger(f.options.minLength)&&f.options.minLength>=8&&f.options.minLength<=128))fail('Use a minLength from 8 to 128',f.at)
      if(Object.keys(f.items).length)fail('auth takes one argument of settings',f.at)
      f.items=[]
    }else if(f.name==='throttle-tavi'){
      f.items=Object.entries(f.items).map(([path,limit])=>{
        if(!path.startsWith('/')||typeof limit!=='number'||!(limit>0))fail('Use a path and a positive limit, such as {"/run": 20}',f.at)
        return {path,limit}
      })
    }
    else{
      // Any other feature: its package says what the second argument may hold, if it takes one.
      const kind=modules.find(m=>m.name===f.name).feature.items
      if(!kind||typeof kind!=='object'){
        if(Object.keys(f.items).length)fail('This feature takes one argument of settings',f.at)
        f.items={}
      }else for(const [key,value] of Object.entries(f.items))
        if(kind.value!=='any'&&typeof value!==kind.value)fail('Use a '+kind.value+' for '+key,f.at)
    }
    delete f.at
  }
  return {code,input,outputs,prompt,inputName,cli,ui,stats,features}
}
