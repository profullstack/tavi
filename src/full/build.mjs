// Turn a loaded full-language program into an executable, a web app, one HTML page or a server module.
import {execFileSync,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {bundler} from '../js-tools.mjs'
import {htmlPage} from '../compiler.mjs'
import {descriptor} from '../footer.mjs'
import {emit,packageModule,runtimePath} from '../full.mjs'
const root=fileURLToPath(new URL('../../',import.meta.url))
const cacheRoot=()=>process.env.TAVI_CACHE_DIR||join(process.env.XDG_CACHE_HOME||join(homedir(),'.cache'),'tavi')

// Write every module of the program to a scratch folder with resolved imports, and bundle from there.
function bundle(full,main,options){
  const dir=mkdtempSync(join(tmpRoot(),'bundle-'))
  try{
    const paths=new Map(full.graph.map((m,i)=>[m.file,join(dir,i+'.js')])),packages=new Map()
    const resolveImport=i=>{
      if(i.kind==='local')return paths.get(i.path)??i.path
      if(i.kind!=='package')return i.spec
      if(!packages.has(i.pkg)){
        const path=join(dir,'package-'+i.pkg+'.js')
        packages.set(i.pkg,path)
        writeFileSync(path,packageModule(i.pkg,runtimePath))
      }
      return packages.get(i.pkg)
    }
    // The entry's own exports are dropped. When another module imports the entry, that module gets a plain copy.
    const shared=full.graph.some(m=>m.imports.some(i=>i.path===full.file))
    for(const m of full.graph)if(m!==full.entry||shared)writeFileSync(paths.get(m.file),emit(m,{at:runtimePath,resolveImport}))
    writeFileSync(join(dir,'entry.js'),emit(full.entry,{at:runtimePath,resolveImport,entry:true}))
    writeFileSync(join(dir,'main.js'),main(name=>JSON.stringify(runtimePath(name))))
    if(full.meta.charts)writeFileSync(join(dir,'chart-view.mjs'),readFileSync(join(root,'src/chart-view.mjs'),'utf8').replace("'./charts.js'",JSON.stringify(join(root,'src/vendor/charts/charts.js'))))
    const out=join(dir,'out.js')
    const modulesPaths=[]
    for(let at=dirname(full.file);;at=dirname(at)){modulesPaths.push(join(at,'node_modules'));if(at===dirname(at))break}
    const run=spawnSync(bundler(),[join(dir,'main.js'),'--bundle','--format=esm','--outfile='+out,'--log-level=warning','--charset=utf8','--legal-comments=inline',...options],
      {encoding:'utf8',env:{...process.env,NODE_PATH:modulesPaths.join(process.platform==='win32'?';':':')}})
    if(run.status!==0)throw Error((run.error?.message??run.stderr).trim())
    return readFileSync(out,'utf8')
  }finally{rmSync(dir,{recursive:true,force:true})}
}
function tmpRoot(){
  const dir=join(cacheRoot(),'work')
  mkdirSync(dir,{recursive:true,mode:0o700})
  return dir
}

// Commands
const literal=text=>{
  // Octal escapes keep any byte safe in C. Split the literal so no line is enormous.
  const data=Buffer.from(text),lines=[]
  for(let i=0;i<data.length;i+=2048){
    let line=''
    for(const b of data.subarray(i,i+2048))line+=b===10?'\\n':b===34?'\\"':b===92?'\\\\':b===63?'\\077':b>=32&&b<127?String.fromCharCode(b):'\\'+b.toString(8).padStart(3,'0')
    lines.push('"'+line+'"')
  }
  return lines.join('\n')||'""'
}
const start=full=>full.meta.page
  ?'const outputs=[];context().sink=o=>outputs.push(o);await main();getHost().write(page('+JSON.stringify(shell(full,{live:false}))+',outputs)+"\\n")\n'
  :'await main()\n'
const command=(full,host,args)=>at=>'import {use} from '+at('host-'+host+'.js')+'\nimport {setUI,context,getHost,page} from '+at('runtime.js')+
  '\nimport main from "./entry.js"\nuse('+args+')\nsetUI('+JSON.stringify(full.meta.ui)+')\n'+start(full)
export function nativeSource(full){
  if(full.reasons.length)throw Error('The native engine does not have '+full.reasons.slice(0,4).join(', ')+'. This program needs Node: build it with tavi build --engine node')
  const code=bundle(full,command(full,'quickjs','globalThis.scriptArgs??[]'),['--platform=neutral','--target=es2023','--external:qjs:*'])
  return '#include <stddef.h>\nextern const char tavi_program[];\nextern const size_t tavi_program_size;\nconst char tavi_program[]=\n'+literal(code)+';\nconst size_t tavi_program_size=sizeof(tavi_program)-1;\n'
}
const cc=(compiler,args)=>{
  const run=spawnSync(compiler,args,{stdio:['ignore','inherit','inherit']})
  if(run.status!==0)throw Error(run.error?.message||'Native build failed')
}
const LIBS=process.platform==='darwin'?['-lm']:['-lm','-lpthread','-ldl']
// The engine takes about 20 seconds to compile, so its object file is kept for the next build.
function engine(compiler){
  const vendor=join(root,'src/vendor/quickjs'),flags=['-std=gnu11','-O2','-w','-DQJS_BUILD_LIBC','-D_GNU_SOURCE']
  const id=createHash('sha256').update(readFileSync(join(vendor,'quickjs-amalgam.c')))
    .update([compiler,spawnSync(compiler,['--version'],{encoding:'utf8'}).stdout,process.arch,...flags].join('\n')).digest('hex').slice(0,24)
  const object=join(cacheRoot(),'engine',id,'quickjs.o')
  if(!existsSync(object)){
    console.error('Compiling the JavaScript engine once for this machine...')
    mkdirSync(dirname(object),{recursive:true})
    const part=object+'.'+process.pid+'.o'
    try{cc(compiler,[...flags,'-c',join(vendor,'quickjs-amalgam.c'),'-o',part]);renameSync(part,object)}
    finally{rmSync(part,{force:true})}
  }
  return object
}
export function executable(full,out,{engine:choice,flags=[]}={}){
  mkdirSync(out,{recursive:true})
  const name=process.platform==='win32'?'app.exe':'app',exe=join(out,name)
  const node=choice==='node'||(!choice&&(full.reasons.length>0||process.platform==='win32'))
  if(node){
    const code=bundle(full,command(full,'node','process.argv.slice(2)'),['--platform=node','--target=node22'])
    return {exe,code,node:true}
  }
  const compiler=process.env.CC||'cc',program=join(out,'program.c')
  writeFileSync(program,nativeSource(full))
  const vendor=join(root,'src/vendor/quickjs')
  cc(compiler,['-std=gnu11','-O2','-DTAVI_ENGINE_OBJECT','-I',vendor,program,join(root,'src/full/engine.c'),engine(compiler),'-o',exe,...flags,...LIBS])
  return {exe}
}
// Everything apps/cli needs to build on its own.
export function commandSources(full,dest){
  writeFileSync(join(dest,'kernel.c'),nativeSource(full))
  for(const file of ['quickjs-amalgam.c','quickjs.h','quickjs-libc.h'])copyFileSync(join(root,'src/vendor/quickjs',file),join(dest,file))
  copyFileSync(join(root,'src/vendor/quickjs/LICENSE'),join(dest,'QUICKJS-LICENSE'))
  copyFileSync(join(root,'src/full/engine.c'),join(dest,'engine.c'))
}

// Screens
const browserOnly=(full,target)=>{
  const bad=[...new Set(full.graph.flatMap(m=>m.imports.filter(i=>i.kind==='node').map(i=>i.spec)))]
  if(bad.length)throw Error(bad.join(', ')+' is not available in '+target+'. Keep Node modules out of a program that runs there')
}
export function shell(full,{live=true}={}){
  const {ui}=full.meta
  const ownMain=full.graph.some(m=>[...m.bound.values()].some(b=>b.pkg==='ui'&&b.name==='main'))
  if(full.meta.page)return htmlPage({...ui,ownMain,formPreview:false,body:live?'<div id="tavi-content" style="display:contents"></div>':'<!--tavi-content-->'})
  return readFileSync(join(root,'templates/web/index.html'),'utf8').replace('<title>Tavi</title>',()=>'<title>'+full.title.replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</title>').replace('Tavi / WebAssembly','Tavi')
}
const config=full=>({page:full.meta.page,ui:{...full.meta.ui,css:undefined,footer:undefined},prompt:full.meta.prompt,input:full.meta.input,title:full.title})
function screenCode(full,offline){
  browserOnly(full,'a browser or a phone app')
  return bundle(full,at=>'import {mount} from '+at('host-web.js')+'\n'+(full.meta.charts?'import {mountCharts} from "./chart-view.mjs"\n':'')+
    'import main from "./entry.js"\nmount(main,'+JSON.stringify({...config(full),offline})+(full.meta.charts?',mountCharts':'')+')\n',
  ['--platform=browser','--target=es2022','--minify-whitespace','--minify-syntax'])
}
// One page with nothing to fetch, for the web views of the native shells.
export function screenPage(full){
  const code=screenCode(full,false).replace(/<\/(script)/gi,'<\\/$1').replace(/<!--/g,'\\x3C!--')
  const script='<script type="module">'+code+'</script>'
  let page=shell(full).replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g,'').replace(/<img src="\.\/icon192\.png"[^>]*>/,'')
  const at=page.lastIndexOf('</body>'),tag='<script type="module" src="./view.js"></script>'
  if(page.includes(tag))return page.replace(tag,()=>script)
  return at<0?page+script:page.slice(0,at)+script+page.slice(at)
}
// With project, the folder is an app target of a kit: index.html and view.js there are yours, so only the generated
// files change and view.js starts the program. Otherwise the folder is written whole and the page loads directly.
export function webApp(full,dest,{offline=true,project=false}={}){
  const template=join(root,'templates/web'),code=screenCode(full,offline)
  mkdirSync(dest,{recursive:true})
  const tag='<script type="module" src="./view.js"></script>',script='<script type="module" src="./app.mjs"></script>'
  let page=shell(full)
  if(page.includes(tag))page=page.replace(tag,script)
  else{const at=page.lastIndexOf('</body>');page=page.slice(0,at)+script+page.slice(at)}
  const icons=[192,512].map(s=>({src:'icon'+s+'.png',sizes:s+'x'+s,type:'image/png'}))
  const files={'app.mjs':code,'app.webmanifest':JSON.stringify({name:full.title,short_name:full.title,start_url:'./',scope:'./',display:'standalone',theme_color:'#172722',background_color:'#f3f5ef',icons}),
    ...(project?{'app.json':JSON.stringify({full:true,title:full.title,ui:full.meta.page?{page}:{}})}:{'index.html':page})}
  // A folder that last held a kernel program keeps no stale parts of it.
  for(const old of ['app.wasm','charts.js','chart-view.mjs',...(project?[]:['app.json','view.js'])])rmSync(join(dest,old),{force:true})
  if(!project)for(const icon of icons)cpSync(join(template,icon.src),join(dest,icon.src))
  const hash=createHash('sha256')
  for(const [name,text] of Object.entries(files)){writeFileSync(join(dest,name),text);hash.update(text)}
  if(project)for(const name of ['index.html','view.js'])hash.update(readFileSync(join(dest,name)))
  if(offline){
    const sw=readFileSync(join(template,'sw.js'),'utf8').replace("'./view.js','./app.json','./app.wasm'",project?"'./view.js','./app.json','./app.mjs'":"'./app.mjs'")
    writeFileSync(join(dest,'sw.js'),sw.replace('__VERSION__',hash.update(sw).digest('hex')))
  }
  const footer=full.meta.ui.footer
  if(footer){
    mkdirSync(join(dest,'.well-known'),{recursive:true})
    writeFileSync(join(dest,'.well-known/openwebring.json'),JSON.stringify(descriptor({site:footer.site,name:footer.name??full.title}),null,2)+'\n')
  }
  return dest
}
// program.mjs for the API and MCP servers: evaluate(input) gives the outputs of one run.
export const serverModule=full=>bundle(full,at=>'import {use} from '+at('host-node.js')+'\nimport {setUI,evaluate as run,page,show} from '+at('runtime.js')+
  '\nimport main from "./entry.js"\nuse([])\nsetUI('+JSON.stringify({...full.meta.ui,css:undefined,footer:undefined})+')\n'+
  'export async function evaluate(input=""){\n  const all=await run(main,input),plain=v=>typeof v==="number"&&Number.isFinite(v)?v:show(v)\n'+
  '  return {outputs:all.filter(o=>!o.chart&&!o.node).map(o=>({label:o.label||"Result",value:plain(o.value),...(o.tool?{tool:true}:{})})),charts:all.filter(o=>o.chart).map(o=>o.chart)'+
  (full.meta.page?',html:page('+JSON.stringify(shell(full,{live:false}))+',all)':'')+'}\n}\n',['--platform=node','--target=node22'])
// What the C generator needs to show the page in a GTK, SwiftUI or Android shell.
export const screenIR=full=>({code:[],input:null,outputs:[],prompt:null,inputName:null,cli:false,stats:false,features:[],ui:{screen:full.title,subtitle:full.meta.ui.subtitle,page:screenPage(full)}})
