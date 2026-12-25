// The full language. A .tavi file is TypeScript with a few additions. Programs that fit the kernel in
// compiler.mjs still compile to C and WebAssembly. Anything larger comes here: it runs on Node with tavi run,
// in a small native executable with tavi build, and in the page or web view of every app target.
import {createRequire,registerHooks,stripTypeScriptTypes,isBuiltin} from 'node:module'
import {existsSync,readFileSync,statSync} from 'node:fs'
import {basename,dirname,extname,join,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {compile,packageName} from './compiler.mjs'
import {modules} from './modules.mjs'
import {project,projectModule} from './packages.mjs'
import {fullPackages,extras} from './full/packages.mjs'
import {derives,DeriveError} from './full/derive-types.mjs'
const require=createRequire(import.meta.url)
const runtimeURL=name=>new URL('./full/'+name,import.meta.url).href
export const runtimePath=name=>fileURLToPath(runtimeURL(name))
const reserved=new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static await implements interface package private protected public'.split(' '))
// Names a .tavi file may use without importing them, unless it declares its own.
export const ambient=['print','readText','readBytes']
const browserNames='window document navigator location history screen localStorage sessionStorage indexedDB alert confirm prompt requestAnimationFrame cancelAnimationFrame getComputedStyle matchMedia Image Audio AudioContext Element HTMLElement Node Event CustomEvent KeyboardEvent PointerEvent MouseEvent FileReader File MutationObserver ResizeObserver IntersectionObserver customElements DOMParser XMLHttpRequest Notification caches self ImageData ImageBitmap createImageBitmap OffscreenCanvas Path2D CanvasRenderingContext2D DOMRect DOMPoint DOMMatrix FontFace XMLSerializer Range Selection getSelection ClipboardItem DataTransfer DragEvent TouchEvent WheelEvent InputEvent ClipboardEvent SubmitEvent SVGElement HTMLInputElement HTMLTextAreaElement HTMLSelectElement HTMLButtonElement HTMLFormElement HTMLAnchorElement HTMLImageElement HTMLCanvasElement HTMLVideoElement HTMLAudioElement HTMLDialogElement HTMLTemplateElement ShadowRoot DocumentFragment Text Comment NodeFilter SharedWorker VideoFrame VideoDecoder VideoEncoder AudioDecoder AudioEncoder ImageDecoder MediaRecorder MediaStream MediaSource RTCPeerConnection SpeechSynthesisUtterance speechSynthesis PerformanceObserver requestIdleCallback cancelIdleCallback devicePixelRatio innerWidth innerHeight scrollX scrollY visualViewport isSecureContext crossOriginIsolated WebGLRenderingContext WebGL2RenderingContext IDBKeyRange URLPattern'.split(' ')
const known=new Set([...Object.getOwnPropertyNames(globalThis),...browserNames,'undefined','arguments','require','module','exports','__filename','__dirname'])
// What the native engine does not have. A program that uses one of these is built with Node inside instead.
const nodeOnly=new Set([...browserNames,...'fetch Request Response Headers URL URLSearchParams Buffer process crypto WebSocket EventSource structuredClone Blob FormData ReadableStream WritableStream TransformStream CompressionStream DecompressionStream Intl WebAssembly Worker MessageChannel BroadcastChannel setImmediate global require module __filename __dirname'.split(' ')])

const position=(text,at)=>{const lines=text.slice(0,at).split('\n');return lines.length+':'+(lines.at(-1).length+1)}
function problem(text,at,message){return Object.assign(Error(position(text,at)+'  '+message),{pos:at})}

// Whether a program the kernel refused is worth compiling here. Wrong types, misspelled names and version pins
// are mistakes in either language, so those errors stand.
export function beyondKernel(error){
  if(!error.phase)return /^Device (programs only|imports require)/.test(error.message)
  const text=error.message.replace(/^\d+:\d+\s+/,'')
  if(/ is pinned to |^Run tavi install ui/.test(text))return false
  if(error.phase==='parse')return true
  const unknown=/^Unknown (?:name|function) (\w+)$/.exec(text)
  if(unknown)return known.has(unknown[1])&&unknown[1]!=='name'
  return !/^(Expected (number|string|bytes|number\[\]), found|Unknown property|Duplicate const|Machine |A leaderboard ranks|No printed number|siteFooter needs|The css package|Use a |Give )|expects \d+ arguments$/.test(text)
}

// type Month = number where self >= 1 && self <= 12
// becomes a type and a value of the same name on the same line. typed keeps a brand for the type checker.
export function refinements(source,typed=false){
  if(!/\bwhere\b/.test(source))return {code:source,rules:[]}
  const rules=[],names=new Set()
  let out='',i=0,start=true
  const templates=[]
  while(i<source.length){
    const c=source[i]
    if(start&&!templates.length){
      const m=/^([ \t]*)(export[ \t]+)?type[ \t]+([A-Za-z_$][\w$]*)[ \t]*=[ \t]*([^=\n;]+?)[ \t]+where[ \t]+([^\n]+)/.exec(source.slice(i,i+4000))
      if(m){
        const [all,indent,exp='',name,type]=m
        const rule=m[5].replace(/\s+\/\/.*$/,'').replace(/;?\s*$/,'')
        const base=type.trim(),parent=names.has(base)?base:'undefined'
        names.add(name)
        rules.push({name,base,rule,at:i+indent.length})
        out+=indent+exp+'type '+name+' = '+base+(typed?' & {readonly [__rule_'+name+']: true}; declare const __rule_'+name+': unique symbol':'')+'; '+
          exp+'const '+name+' = __refine'+(typed?'<'+name+', '+base+'>':'')+'('+JSON.stringify(name)+', '+JSON.stringify(rule)+', (self: '+base+') => ('+rule+'), '+parent+');'
        i+=all.length
        start=false
        continue
      }
    }
    if(c==='\n'){out+=c;i++;start=true;continue}
    if(c!==' '&&c!=='\t')start=false
    if(c==='/'&&source[i+1]==='/'){const end=source.indexOf('\n',i);const to=end<0?source.length:end;out+=source.slice(i,to);i=to;continue}
    if(c==='/'&&source[i+1]==='*'){const end=source.indexOf('*/',i+2);const to=end<0?source.length:end+2;out+=source.slice(i,to);i=to;continue}
    if(c==='"'||c==="'"){
      let j=i+1
      while(j<source.length&&source[j]!==c&&source[j]!=='\n')j+=source[j]==='\\'?2:1
      out+=source.slice(i,j+1);i=j+1;continue
    }
    // Template literals nest through ${ }. Track the depth so text inside one is never rewritten.
    if(c==='`'||(c==='}'&&templates.at(-1)===0)){
      if(c==='}')templates.pop()
      let j=i+1,open=false
      while(j<source.length&&source[j]!=='`'){
        if(source[j]==='\\'){j+=2;continue}
        if(source[j]==='$'&&source[j+1]==='{'){open=true;j++;break}
        j++
      }
      if(open)templates.push(0)
      out+=source.slice(i,j+1);i=j+1;continue
    }
    if(templates.length){if(c==='{')templates[templates.length-1]++;if(c==='}')templates[templates.length-1]--}
    out+=c;i++
  }
  return {code:out,rules}
}
// Node calls its own type eraser experimental. Everything else it warns about still shows.
const warn=process.emitWarning
process.emitWarning=function(w,...rest){if(!String(w?.message??w).startsWith('stripTypeScriptTypes is an experimental'))return warn.call(process,w,...rest)}
export function erase(source,file){
  if(!/\.(tavi|[cm]?ts)$/.test(file))return source
  try{return stripTypeScriptTypes(source,{mode:'strip'})}
  catch(e){
    if(e.code==='ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX')return stripTypeScriptTypes(source,{mode:'transform'})
    throw e
  }
}
const {parse}=require('./vendor/acorn/acorn.mjs')
function* children(node){
  for(const key in node){
    const v=node[key]
    if(Array.isArray(v)){for(const x of v)if(x&&typeof x.type==='string')yield [x,key]}
    else if(v&&typeof v.type==='string')yield [v,key]
  }
}
// Every name a file declares anywhere, and every name it reads. A name that is read and never declared is a typo
// or a global. Scopes are not modeled: this catches misspellings, tavi check catches the rest.
function namesOf(ast){
  const declared=new Set(),used=new Map()
  const pattern=n=>{
    if(!n)return
    if(n.type==='Identifier')declared.add(n.name)
    else if(n.type==='ObjectPattern')n.properties.forEach(p=>pattern(p.value??p.argument))
    else if(n.type==='ArrayPattern')n.elements.forEach(pattern)
    else if(n.type==='AssignmentPattern')pattern(n.left)
    else if(n.type==='RestElement')pattern(n.argument)
  }
  const stack=[ast]
  while(stack.length){
    const n=stack.pop()
    if(n.type==='VariableDeclarator')pattern(n.id)
    if(/^(Function|Class|ArrowFunction)/.test(n.type)){if(n.id)pattern(n.id);n.params?.forEach(pattern)}
    if(n.type==='CatchClause')pattern(n.param)
    if(/^Import.*Specifier$/.test(n.type)){declared.add(n.local.name);continue}
    if(n.type==='Identifier'&&!used.has(n.name))used.set(n.name,n.start)
    if(n.type==='UnaryExpression'&&n.operator==='typeof'&&n.argument.type==='Identifier')continue
    for(const [child,key] of children(n)){
      if(child.type==='Identifier'){
        if((key==='property'||key==='key')&&!n.computed&&!(n.type==='Property'&&n.shorthand))continue
        if(key==='label'||n.type==='MetaProperty'||key==='exported'||(key==='local'&&n.type==='ExportSpecifier'&&n.source))continue
      }
      if(n.type==='ExportNamedDeclaration'&&n.source&&key==='specifiers')continue
      stack.push(child)
    }
  }
  return {declared,used}
}

const packageOf=(spec,pins)=>{
  const bare=spec.startsWith('tavi:')?spec.slice(5):spec
  if(fullPackages.some(p=>p.name===bare))return bare
  const name=packageName(bare)
  return modules.some(m=>m.name===name)||Object.hasOwn(pins,bare)?name:null
}
const suffixes=['','.tavi','.ts','.js','.mjs','/index.tavi','/index.ts','/index.js']
function local(spec,from){
  const path=spec.startsWith('file:')?fileURLToPath(spec):resolve(dirname(from),spec)
  for(const s of suffixes)if(existsSync(path+s)&&statSync(path+s).isFile())return path+s
  return null
}
const isLocal=spec=>/^(\.{1,2}(\/|$)|\/|file:)/.test(spec)

// alone: a source text with no folder around it, from the MCP server. It may only import Tavi's own packages.
export function loadText(source){
  const m=analyze('/main.tavi',source,{},true),meta=settings(m,[m])
  return {file:'/main.tavi',entry:m,graph:[m],meta,reasons:[],title:meta.ui.screen||'Main'}
}
export const checkText=source=>{loadText(source)}
export function analyze(file,source=readFileSync(file,'utf8'),pins=project(dirname(file)).config.dependencies,alone=false){
  const tavi=/\.tavi$/.test(file),{code:early,rules}=tavi?refinements(source):{code:source,rules:[]}
  let refined=early
  if(tavi)try{refined=derives(early,rules,file).code}catch(e){if(e instanceof DeriveError)throw problem(early,e.at??0,e.message);throw e}
  let code,ast
  try{
    code=erase(refined,file)
    ast=parse(code,{ecmaVersion:'latest',sourceType:'module',allowHashBang:true})
  }catch(e){
    if(e.pos!==undefined&&code)throw Object.assign(problem(code,e.pos,e.message.replace(/ \(\d+:\d+\)$/,'')),{syntax:true})
    // The type eraser puts the line number and a caret at the top of the stack.
    const [,row,mark]=/^[^\n]*:(\d+)\n(?:[^\n]*\n){1,3}?( *)\^/.exec(e.stack??'')??[]
    if(!row)throw e
    const at=refined.split('\n').slice(0,row-1).reduce((n,l)=>n+l.length+1,0)+mark.length
    throw Object.assign(problem(refined,at,e.message.split('\n')[0]),{syntax:true})
  }
  const imports=[],bound=new Map(),{declared,used}=namesOf(ast)
  const add=(node,names=[])=>{
    const spec=node.value,pkg=tavi||spec.startsWith('tavi:')?packageOf(spec,pins):null
    const kind=pkg?'package':isLocal(spec)?'local':isBuiltin(spec)?'node':'npm'
    if(alone&&kind!=='package')throw problem(code,node.start,'Only Tavi packages can be imported here. Run '+spec+' with the tavi command')
    const entry={spec,start:node.start,end:node.end,pkg,kind,names,path:null}
    if(kind==='local'){
      entry.path=local(spec,file)
      if(!entry.path)throw problem(code,node.start,'Cannot find '+spec)
    }
    if(kind==='npm'){
      if(spec.startsWith('tavi:'))throw problem(code,node.start,'Unknown package '+spec.slice(5)+'. Run tavi search to list packages.')
      if(!require('node:module').findPackageJSON?.(spec.split('/').slice(0,spec[0]==='@'?2:1).join('/'),pathToFileURL(file)))
        throw problem(code,node.start,'Unknown package '+spec+'. Run tavi search to list packages.')
    }
    if(pkg&&typeof pins[pkg]==='string'){
      const version=modules.find(m=>m.name===pkg)?.version
      if(version&&version!==pins[pkg])throw problem(code,node.start,pkg+' is pinned to '+pins[pkg]+', bundled version is '+version)
    }
    imports.push(entry)
    return entry
  }
  const edits=[]
  for(const node of ast.body){
    if(node.type==='ImportDeclaration'){
      // As in TypeScript, an import that is only used as a type is dropped.
      const kept=node.specifiers.filter(s=>used.has(s.local.name))
      if(tavi&&node.specifiers.length&&!kept.length){
        const pkg=packageOf(node.source.value,pins)
        if(!pkg&&!alone&&isLocal(node.source.value)&&!local(node.source.value,file))throw problem(code,node.source.start,'Cannot find '+node.source.value)
        if(pkg)checkExports(node,pkg)
        edits.push([node.start,node.end,''])
        continue
      }
      const entry=add(node.source,node.specifiers.map(s=>s.type==='ImportSpecifier'?s.imported.name??s.imported.value:s.type==='ImportNamespaceSpecifier'?'*':'default'))
      entry.node=node
      if(entry.pkg)checkExports(node,entry.pkg)
      for(const s of node.specifiers)if(entry.pkg&&s.type==='ImportSpecifier')bound.set(s.local.name,{pkg:entry.pkg,name:s.imported.name})
      if(tavi&&kept.length<node.specifiers.length&&kept.every(s=>s.type==='ImportSpecifier')){
        entry.kept=kept
        edits.push([node.start,node.source.start,'import {'+kept.map(s=>code.slice(s.start,s.end)).join(', ')+'} from '])
      }
    }else if(/^Export(Named|All)Declaration$/.test(node.type)&&node.source)add(node.source).node=node
  }
  function checkExports(node,pkg){
    const available=packageExports(pkg,pins)
    for(const s of node.specifiers)if(s.type==='ImportSpecifier'&&!available.includes(s.imported.name))
      throw problem(code,s.start,available.length>24?pkg+' has no '+s.imported.name+'. Run tavi info '+pkg+' for its exports':pkg+' exports '+available.join(', '))
  }
  const stack=[ast]
  while(stack.length){
    const n=stack.pop()
    if(n.type==='ImportExpression'&&n.source.type==='Literal'&&typeof n.source.value==='string')add(n.source)
    else if(n.type==='ImportExpression'&&alone)throw problem(code,n.start,'Use import with a quoted package name here')
    for(const [child] of children(n))stack.push(child)
  }
  const needs=tavi?ambient.filter(n=>used.has(n)&&!declared.has(n)):[]
  for(const [name,at] of used)if(tavi&&!declared.has(name)&&!known.has(name)&&!needs.includes(name)&&name!=='__refine')
    throw problem(code,at,'Unknown name '+name)
  if(rules.length)needs.push('__refine')
  return {file,tavi,source,code,ast,imports,bound,declared,used,needs,edits,rules,pins}
}
export function packageExports(name,pins={}){
  const full=fullPackages.find(p=>p.name===name)
  if(full)return full.exports
  const pkg=modules.find(m=>m.name===name)??projectModule(name)
  return [...pkg.exports,...extras[name]??[]]
}

// A package as a JavaScript module. at(name) gives the address of a runtime file.
export function packageModule(name,at){
  const full=fullPackages.find(p=>p.name===name)
  if(full)return 'export * from '+JSON.stringify(at(full.file))+'\n'
  const pkg=modules.find(m=>m.name===name)??projectModule(name),runtime=JSON.stringify(at('runtime.js'))
  let out='import {element,chart as __chart,__length} from '+runtime+'\n'
  if(name==='stl')out+='export * from '+JSON.stringify(at('stl.js'))+'\n'
  else if(name==='cli')out+='export {readArgs,args,exit,readLine} from '+runtime+'\n'
  else if(name==='mcp')out+='export {tool} from '+runtime+'\n'
  else if(name==='ui')out+='export {textInput,metric,progressBar,state} from '+runtime+'\nexport const screen=()=>{},sampleButton=screen,clearButton=screen\n'+
    pkg.elements.filter(e=>!reserved.has(e)).map(e=>'export const '+e+'=element('+JSON.stringify(e)+')\n').join('')
  else if(name==='charts')out+='export const chart=__chart\n'+pkg.builtins.filter(b=>b!=='chart').map(b=>'export const '+b+'=(title,data)=>__chart('+JSON.stringify(b.replace(/Chart$/,''))+',title,data)\n').join('')
  else for(const b of pkg.builtins??[])out+='export const '+b+'=()=>{throw Error('+JSON.stringify(name==='hqtui'?b+' works in a program that fits the kernel. Keep machine dashboards in their own file':'Write '+b+'(...) as a statement of the main program, with literal settings')+')}\n'
  // The numeric functions a package is written in. Text length counts characters there, as in the kernel.
  const source=pkg.source.replace(/\bprint\b/g,'print')
  if(/\bfunction\b/.test(source)){
    const code=erase(source,'package.ts'),ast=parse(code,{ecmaVersion:'latest',sourceType:'module'}),edits=[]
    const stack=[ast]
    while(stack.length){
      const n=stack.pop()
      if(n.type==='MemberExpression'&&!n.computed&&n.property.name==='length')edits.push([n.start,n.start,'__length('],[n.object.end,n.end,')'])
      for(const [child] of children(n))stack.push(child)
    }
    out+=apply(code,edits)+'\nexport {'+ast.body.filter(n=>n.type==='FunctionDeclaration').map(n=>n.id.name).join(',')+'}\n'
  }
  return out
}
export function apply(code,edits){
  let out=code
  for(const [from,to,text] of edits.map((e,i)=>[...e,i]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]||b[3]-a[3])){
    // Keep the lines, so errors name the line the author wrote.
    const lines=out.slice(from,to).split('\n').length-text.split('\n').length
    out=out.slice(0,from)+text+'\n'.repeat(Math.max(0,lines))+out.slice(to)
  }
  return out
}

// Settings that shape an app before it runs: its title, look, footer and server features. They are read from the
// source as literal values and checked by the same compiler code the kernel uses.
const literal=(node,fail)=>{
  if(node.type==='Literal'&&['string','number','boolean'].includes(typeof node.value))return JSON.stringify(node.value)
  if(node.type==='TemplateLiteral'&&!node.expressions.length)return JSON.stringify(node.quasis[0].value.cooked)
  if(node.type==='ObjectExpression')return '{'+node.properties.map(p=>{
    if(p.type!=='Property'||p.computed||p.method)fail(p)
    return JSON.stringify(p.key.name??String(p.key.value))+': '+literal(p.value,fail)
  }).join(', ')+'}'
  fail(node)
}
function settings(m,graph){
  const meta={ui:{},features:[],prompt:null,input:false,cli:false,tools:[],page:false,charts:false}
  const groups={ui:[],page:[],features:[]},blank=[]
  const isStatic=b=>{
    if(!b)return null
    if(b.pkg==='ui')return ['screen','sampleButton','clearButton'].includes(b.name)?'ui':null
    if(b.pkg==='css-tavi'||b.pkg==='footer-tavi')return 'page'
    if(b.pkg==='cross-promo-tavi')return 'promo'
    return modules.find(x=>x.name===b.pkg)?.feature&&modules.find(x=>x.name===b.pkg).builtins.includes(b.name)?'features':null
  }
  const call=(b,node)=>b.name+'('+node.arguments.map(a=>literal(a,n=>{throw problem(m.code,n.start,'Use literal values in '+b.name+'(...). They are read when the app is built')})).join(', ')+')'
  const kernel=(b,source)=>{
    try{return compile(source,m.pins,n=>projectModule(n))}
    catch(e){throw problem(m.code,b.at,e.message.replace(/^\d+:\d+\s+/,''))}
  }
  for(const node of m.ast.body){
    const c=node.type==='ExpressionStatement'&&node.expression.type==='CallExpression'&&node.expression.callee.type==='Identifier'?node.expression:null
    const b=c&&m.bound.get(c.callee.name),group=isStatic(b)
    if(!group)continue
    const item={...b,at:c.start,text:call(b,c)}
    if(group==='promo'){
      const block=kernel(item,'import { main } from "ui"\nimport { promo } from "cross-promo-tavi"\nmain()\n'+item.text).ui.body.slice('<main></main>'.length)
      m.edits.push([node.start,node.end,'__html('+JSON.stringify(block)+')'])
      if(!m.needs.includes('__html'))m.needs.push('__html')
      meta.page=true
      continue
    }
    groups[group].push(item)
    blank.push([node.start,node.end,';'])
  }
  m.edits.push(...blank)
  const labels=[]
  for(const mod of graph){
    if(mod.imports.some(i=>i.pkg==='charts'))meta.charts=true
    if([...mod.bound.values()].some(b=>b.pkg==='css-tavi'||b.pkg==='footer-tavi'||(b.pkg==='ui'&&modules.find(x=>x.name==='ui').elements.includes(b.name))))meta.page=true
    const stack=[mod.ast]
    while(stack.length){
      const n=stack.pop()
      if(n.type==='CallExpression'&&n.callee.type==='Identifier'){
        const name=n.callee.name,b=mod.bound.get(name),first=n.arguments[0],title=first?.type==='Literal'&&typeof first.value==='string'?first.value:null
        const ambientCall=mod.needs.includes(name)
        if((ambientCall&&/^read/.test(name))||(b?.pkg==='cli'&&/^read/.test(b.name))||(b?.pkg==='ui'&&b.name==='textInput')){
          meta.input=true
          if(b?.name==='textInput'){meta.ui.input??=title??'Input'}
          else if(title)meta.prompt??=title
          if(b)meta.cli=true
        }
        if(title&&n.arguments.length>1&&((ambientCall&&name==='print')||(b?.pkg==='ui'&&['metric','progressBar'].includes(b.name))))labels.push(title)
        if(b?.pkg==='mcp'&&b.name==='tool'){
          const [id,description]=n.arguments.map(a=>a.type==='Literal'&&typeof a.value==='string'?a.value:null)
          if(!id||!description?.trim()||n.arguments.length!==3)throw problem(mod.code,n.start,'Use tool("name", "description", value) with a literal name and description')
          if(!/^[a-zA-Z0-9_.-]{1,64}$/.test(id))throw problem(mod.code,n.start,'Invalid MCP tool name')
          if(meta.tools.some(t=>t.name===id))throw problem(mod.code,n.start,'Duplicate MCP tool '+id)
          meta.tools.push({name:id,description})
        }
      }
      for(const [child] of children(n))stack.push(child)
    }
  }
  const imports=items=>[...new Set(items.map(x=>x.pkg))].map(p=>'import { '+[...new Set(items.filter(x=>x.pkg===p).map(x=>x.name))].join(', ')+' } from "'+p+'"').join('\n')
  const texts=items=>items.map(x=>x.text).join('\n')
  if(groups.ui.length){
    const label=meta.ui.input?[{pkg:'ui',name:'textInput'}]:[]
    Object.assign(meta.ui,kernel(groups.ui[0],imports([...groups.ui,...label])+'\n'+(meta.ui.input?'const text = await textInput('+JSON.stringify(meta.ui.input)+')\n':'')+texts(groups.ui)+'\nprint("x", 1)').ui)
  }
  if(groups.page.length||m.imports.some(i=>i.pkg==='css-tavi')){
    const css=m.imports.some(i=>i.pkg==='css-tavi')&&!groups.page.some(x=>x.pkg==='css-tavi')?'import { look } from "css-tavi"\n':''
    const {css:sheet,footer}=kernel(groups.page[0]??{at:0},css+imports([{pkg:'ui',name:'main'},...groups.page])+'\nmain()\n'+texts(groups.page)).ui
    Object.assign(meta.ui,{css:sheet,footer})
  }
  if(groups.features.length)
    meta.features=kernel(groups.features[0],imports(groups.features)+'\n'+texts(groups.features)+'\n'+[...new Set(labels)].slice(0,60).map(l=>'print('+JSON.stringify(l)+', 1)').join('\n')+(labels.length?'':'\nprint(1)')).features
  return meta
}

export function loadFull(file,source){
  file=resolve(file)
  const pins=project(dirname(file)).config.dependencies,graph=[],seen=new Map()
  const visit=(path,text)=>{
    if(seen.has(path))return
    let m
    try{m=analyze(path,text,pins)}
    catch(e){if(path===file)throw e;throw Object.assign(Error(path+':'+e.message),{elsewhere:true})}
    seen.set(path,m);graph.push(m)
    for(const i of m.imports)if(i.kind==='local'&&/\.(tavi|[cm]?[jt]s)$/.test(i.path))visit(i.path)
  }
  visit(file,source)
  const entry=graph[0],meta=settings(entry,graph)
  const reasons=[...new Set(graph.flatMap(m=>[
    ...[...m.used.keys()].filter(n=>nodeOnly.has(n)&&!m.declared.has(n)),
    ...m.imports.filter(i=>i.kind==='node'||i.kind==='npm').map(i=>i.spec),
    ...m.imports.filter(i=>i.pkg==='effects'&&i.names.some(n=>n==='net'||n==='*')).map(()=>'net')]))]
  return {file,entry,graph,meta,reasons,title:meta.ui.screen||basename(file,extname(file)).replaceAll('-',' ').replace(/^./,s=>s.toUpperCase())}
}

// The JavaScript of one module. entry turns the main program into a function that can run many times.
export function emit(m,{at,resolveImport,entry=false}){
  const edits=[...m.edits],hoisted=[]
  for(const node of m.ast.body){
    if(node.type==='ExpressionStatement'&&!edits.some(e=>e[0]===node.start&&e[1]===node.end))shown(node)
    if(!entry)continue
    if(node.type==='ImportDeclaration'){
      const i=m.imports.find(i=>i.node===node)
      if(!i)continue
      const from=JSON.stringify(resolveImport(i))
      hoisted.push(node.specifiers.length?(i.kept?'import {'+i.kept.map(s=>m.code.slice(s.start,s.end)).join(', ')+'} from ':m.code.slice(node.start,node.source.start))+from:'import '+from)
      for(let k=edits.length-1;k>=0;k--)if(edits[k][0]>=node.start&&edits[k][1]<=node.end)edits.splice(k,1)
      edits.push([node.start,node.end,''])
    }else if(node.type==='ExportNamedDeclaration')edits.push(node.declaration?[node.start,node.declaration.start,'']:[node.start,node.end,''])
    else if(node.type==='ExportAllDeclaration')edits.push([node.start,node.end,''])
    else if(node.type==='ExportDefaultDeclaration')edits.push([node.start,node.declaration.start,node.declaration.id?'':'void '])
  }
  // An element or a call that returns one, written as a statement at any depth, goes on the page.
  function shown(node){
    if(!m.tavi)return
    const stack=[node]
    while(stack.length){
      const n=stack.pop()
      if(n.type==='ExpressionStatement'&&n.expression.type==='CallExpression'&&n.expression.callee.type==='Identifier'){
        const b=m.bound.get(n.expression.callee.name)
        if(b?.pkg==='ui'&&modules.find(x=>x.name==='ui').elements.includes(b.name))edits.push([n.expression.start,n.expression.start,'__show('],[n.expression.end,n.expression.end,')'])
      }
      for(const [child] of children(n))stack.push(child)
    }
  }
  for(const node of m.ast.body)if(node.type!=='ExpressionStatement')shown(node)
  if(resolveImport)for(const i of m.imports)if(!entry||!i.node)edits.push([i.start,i.end,JSON.stringify(resolveImport(i))])
  const show=edits.some(e=>e[2]==='__show(')
  const names=[...m.needs,...show?['__show']:[]]
  const prelude=names.length?'import {'+names.join(',')+'} from '+JSON.stringify(at('runtime.js'))+';':''
  let body=apply(m.code,edits)
  if(body.startsWith('#!'))body='//'+body
  return entry?prelude+hoisted.join(';')+';export default async function(){'+body+'\n}\n':prelude+(body.startsWith('//')?'\n':'')+body
}

// Load .tavi files, and the packages they import, in this Node process.
let hooked=false
export function hookNode(){
  if(hooked)return
  hooked=true
  registerHooks({
    resolve(spec,context,next){
      const parent=context.parentURL?.startsWith('file:')?fileURLToPath(context.parentURL):null
      if(/^tavi-(package|entry):/.test(spec))return {url:spec,format:'module',shortCircuit:true}
      if(parent&&(parent.endsWith('.tavi')||spec.startsWith('tavi:'))){
        const pkg=packageOf(spec,project(dirname(parent)).config.dependencies)
        if(pkg)return {url:'tavi-package:'+pkg,format:'module',shortCircuit:true}
      }
      if(parent&&isLocal(spec)){
        const path=local(spec,parent)
        if(path&&/\.(tavi|ts|js|mjs)$/.test(path))return path.endsWith('.tavi')?{url:pathToFileURL(path).href,format:'module',shortCircuit:true}:next(
          // require() inside a CommonJS package takes a path, not an address.
          [...context.conditions??[]].includes('require')?path:pathToFileURL(path).href,context)
      }
      return next(spec,context)
    },
    load(url,context,next){
      // The main program as a function, for a server that runs it once per request.
      if(url.startsWith('tavi-entry:')){
        const m=programs.get(fileURLToPath(url.slice(11)))
        return {format:'module',shortCircuit:true,source:emit(m,{at:runtimeURL,entry:true,resolveImport:i=>i.kind==='package'?'tavi-package:'+i.pkg:i.kind==='local'?pathToFileURL(i.path).href:i.kind==='npm'?pathToFileURL(createRequire(m.file).resolve(i.spec)).href:i.spec})}
      }
      if(url.startsWith('tavi-package:'))return {format:'module',shortCircuit:true,source:packageModule(url.slice(13),runtimeURL)}
      if(url.startsWith('file:')&&new URL(url).pathname.endsWith('.tavi')){
        const file=fileURLToPath(url),program=programs.get(file)
        return {format:'module',shortCircuit:true,source:emit(program??analyze(file),{at:runtimeURL})}
      }
      if(url.startsWith('file:')&&/\.[m]?ts$/.test(new URL(url).pathname))
        return {format:'module',shortCircuit:true,source:erase(readFileSync(new URL(url),'utf8'),url)}
      return next(url,context)
    }
  })
}
const programs=new Map()
export async function prepare(full,args=[]){
  hookNode()
  for(const m of full.graph)programs.set(m.file,m)
  const runtime=await import('./full/runtime.js')
  ;(await import('./full/host-node.js')).use(args)
  runtime.setUI(full.meta.ui)
  return runtime
}
export async function runFull(full,args,input){
  const runtime=await prepare(full,args)
  if(input!==undefined){
    let left=input
    const host=runtime.getHost()
    runtime.setHost({...host,args,terminal:()=>false,read:()=>{const b=left;left=null;return b}})
  }
  process.argv=[process.execPath,full.file,...args]
  const outputs=[]
  if(full.meta.page)runtime.context().sink=o=>outputs.push(o)
  try{await import(pathToFileURL(full.file).href)}
  catch(e){
    const frames=(e?.stack??String(e)).split('\n').filter(l=>!/^\s+at .*(node:internal|\/src\/full\/|\/src\/full\.mjs|\/src\/cli\.mjs)/.test(l))
    console.error(frames.join('\n'))
    process.exitCode=1
    return
  }
  if(full.meta.page){
    const {shell}=await import('./full/build.mjs')
    runtime.context().sink=null
    runtime.getHost().write(runtime.page(shell(full,{live:false}),outputs)+'\n')
  }
}
