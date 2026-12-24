import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,cpSync,mkdirSync,rmSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,basename} from 'node:path'
import {wasm} from './wasm.mjs'
import {native} from './native.mjs'
import {descriptor} from './footer.mjs'
import {modules} from './modules.mjs'
import {readdirSync,existsSync} from 'node:fs'
const root=fileURLToPath(new URL('../',import.meta.url))
export function web(dest,ir,file,init=true){
  if(init)cpSync(join(root,'templates/web'),dest,{recursive:true})
  rmSync(join(dest,'app.mjs'),{force:true})
  const files=ir.ui.charts?['chart-view.mjs','charts.js']:[]
  if(files.length){
    cpSync(join(root,'src/vendor/charts/charts.js'),join(dest,'charts.js'))
    cpSync(join(root,'src/chart-view.mjs'),join(dest,'chart-view.mjs'))
  }
  const config={ui:ir.ui,metrics:ir.outputs.filter(o=>!o.chart).length,bars:ir.outputs.map(o=>o.widget==='bar'),textFields:ir.outputs.map(o=>o.ref.type==='string'),prompt:ir.prompt,
    labels:ir.outputs.map(x=>x.label||'Result'),input:ir.input,
    title:ir.ui.screen||basename(file,'.tavi').replaceAll('-',' ').replace(/^./,s=>s.toUpperCase())}
  writeFileSync(join(dest,'app.json'),JSON.stringify(config))
  writeFileSync(join(dest,'app.wasm'),wasm(ir))
  // A page with the house footer is a webring member. The ring reads this descriptor from the site root.
  if(ir.ui.footer){
    mkdirSync(join(dest,'.well-known'),{recursive:true})
    writeFileSync(join(dest,'.well-known/openwebring.json'),JSON.stringify(descriptor({site:ir.ui.footer.site,name:ir.ui.footer.name??config.title}),null,2)+'\n')
  }
  const icons=[192,512].map(s=>({src:'icon'+s+'.png',sizes:s+'x'+s,type:'image/png'}))
  writeFileSync(join(dest,'app.webmanifest'),JSON.stringify({name:config.title,short_name:config.title,start_url:'./',scope:'./',display:'standalone',theme_color:'#172722',background_color:'#f3f5ef',icons}))
  const hash=createHash('sha256')
  for(const path of ['app.wasm','app.json','app.webmanifest','view.js','index.html','icon192.png','icon512.png',...files])hash.update(readFileSync(join(dest,path)))
  const source=readFileSync(join(root,'templates/web/sw.js'),'utf8')
    .replace("'./app.wasm'",["'./app.wasm'",...files.map(f=>"'./"+f+"'")].join(','))
  writeFileSync(join(dest,'sw.js'),source.replace('__VERSION__',hash.update(source).digest('hex')))
}

// A Manifest V3 browser extension for Chrome, Edge and Firefox. The popup is the web app.
// The folder already holds the web template. Extension versions allow digits and dots only.
export function extension(dest,ir,file,version){
  web(dest,ir,file,false)
  for(const name of ['sw.js','app.webmanifest'])rmSync(join(dest,name),{force:true})
  const {title}=JSON.parse(readFileSync(join(dest,'app.json'),'utf8'))
  extensionManifest(dest,title,ir.ui.subtitle,version)
}
function extensionManifest(dest,title,subtitle,version){
  const id=title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'tavi'
  writeFileSync(join(dest,'manifest.json'),JSON.stringify({manifest_version:3,name:title,version:version.replace(/[^0-9.].*$/,'')||'0.1.0',
    description:subtitle||title+', built with Tavi',icons:{192:'icon192.png',512:'icon512.png'},
    action:{default_title:title,default_popup:'index.html',default_icon:{192:'icon192.png'}},
    // WebAssembly needs this source in extension pages. No remote code and no permissions.
    content_security_policy:{extension_pages:"script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"},
    // Firefox requires a data collection statement. The program runs locally and collects nothing.
    // That statement needs Firefox 140 on desktop and 142 on Android.
    browser_specific_settings:{gecko:{id:id+'@tavi.pit.world',strict_min_version:'140.0',data_collection_permissions:{required:['none']}},
      gecko_android:{strict_min_version:'142.0'}}},null,2)+'\n')
}

// An HTTP API over the same WebAssembly program the PWA and the MCP server run.
// Sync writes the program, its description and an OpenAPI 3.1 document. server.mjs is the shell.
// Copy what the program's server features need into the API target: one adapter per feature and
// the vendored @profullstack sources it imports. A package imported by name is pointed at its folder,
// so the target still runs with no npm install.
function serverFeatures(dest,features){
  for(const folder of ['features','vendor']){
    rmSync(join(dest,folder),{recursive:true,force:true})
    mkdirSync(join(dest,folder),{recursive:true})
    writeFileSync(join(dest,folder,'.keep'),'')
  }
  const vendor=new Set()
  if(features.length)cpSync(join(root,'templates/api-features/_shared.mjs'),join(dest,'features/_shared.mjs'))
  for(const {name} of features){
    cpSync(join(root,'templates/api-features',name+'.mjs'),join(dest,'features',name+'.mjs'))
    for(const pkg of modules.find(m=>m.name===name).feature.vendor)vendor.add(pkg)
  }
  const rewrite=dir=>{
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      const path=join(dir,entry.name)
      if(entry.isDirectory())rewrite(path)
      else if(entry.name.endsWith('.js')){
        const source=readFileSync(path,'utf8')
        const depth=path.slice(join(dest,'vendor').length+1).split(/[\\/]/).length-1
        const fixed=source.replace(/(from\s*['"])(?:@profullstack\/)?([a-z0-9-]+)(['"])/g,(all,a,pkg,b)=>vendor.has(pkg)?a+'../'.repeat(depth)+pkg+'/src/index.js'+b:all)
        if(fixed!==source)writeFileSync(path,fixed)
      }
    }
  }
  for(const pkg of vendor){
    const to=join(dest,'vendor',pkg)
    mkdirSync(to,{recursive:true})
    cpSync(join(root,'src/vendor',pkg,'src'),join(to,'src'),{recursive:true})
    for(const file of ['LICENSE','package.json'])if(existsSync(join(root,'src/vendor',pkg,file)))cpSync(join(root,'src/vendor',pkg,file),join(to,file))
  }
  if(vendor.size)rewrite(join(dest,'vendor'))
}
export function api(dest,ir,file,version,name,full=false){
  const title=ir.ui.screen||basename(file).replace(/\.[a-z]+$/,'').replaceAll('-',' ').replace(/^./,s=>s.toUpperCase())
  const outputs=ir.outputs.map(o=>({label:o.label||'Result',text:o.ref.type==='string',...(o.chart?{chart:true}:{})}))
  const features=ir.features??[]
  const config={title,...(full?{full}:{}),input:!!ir.input,outputs,...(ir.ui.charts?{charts:ir.ui.charts}:{}),...(ir.ui.page&&!full?{html:ir.ui.page}:{}),...(features.length?{features}:{})}
  writeFileSync(join(dest,'app.json'),JSON.stringify(config))
  if(!full)writeFileSync(join(dest,'app.wasm'),wasm(ir))
  serverFeatures(dest,features)
  const error={description:'The request was refused',content:{'application/json':{schema:{$ref:'#/components/schemas/Error'}}}}
  const doc={openapi:'3.1.0',info:{title:title+' API',version,description:(ir.ui.subtitle?ir.ui.subtitle+' ':'')+'Generated by Tavi from '+name+(full?'.':'. The program runs in WebAssembly with no host imports.')},
    paths:{
      '/health':{get:{operationId:'health',summary:'Liveness check',responses:{200:{description:'The server is up',content:{'application/json':{schema:{type:'object',properties:{ok:{type:'boolean'}},required:['ok']}}}}}}},
      '/openapi.json':{get:{operationId:'describe',summary:'This document',responses:{200:{description:'OpenAPI 3.1'}}}},
      '/run':{post:{operationId:'run',summary:'Run the program'+(ir.input?' on a UTF-8 string':''),
        requestBody:{required:!!ir.input,content:{'application/json':{schema:{$ref:'#/components/schemas/Request'}},'text/plain':{schema:{type:'string',maxLength:65536}}}},
        responses:{200:{description:'The results, in the order the program prints them',content:{'application/json':{schema:{$ref:'#/components/schemas/Result'}}}},400:error,413:error}}}},
    components:{schemas:{
      Request:{type:'object',properties:{input:{type:'string',maxLength:65536,description:ir.ui.input||ir.prompt||'Text for the program'}},...(ir.input?{required:['input']}:{}),additionalProperties:true},
      Result:{type:'object',required:['title','outputs'],properties:{title:{type:'string'},
        outputs:{type:'array',description:outputs.filter(o=>!o.chart).map(o=>o.label).join(', ')||'No printed results',items:{type:'object',required:['label','value'],properties:{label:{type:'string'},value:{type:['number','string']}}}},
        charts:{type:'array',items:{type:'object'}},html:{type:'string'}}},
      Error:{type:'object',required:['error'],properties:{error:{type:'object',required:['message','status'],properties:{message:{type:'string'},status:{type:'integer'}}}}}}}}
  writeFileSync(join(dest,'openapi.json'),JSON.stringify(doc,null,2)+'\n')
}

// A local MCP server over the same WebAssembly program: one "run" tool for the whole program,
// plus each tool the program declares. Sync writes the program, its description and mcp.json,
// the entry a client's configuration needs, with this project's absolute path.
export function mcp(dest,ir,file,version,name,full=false){
  const title=ir.ui.screen||basename(file).replace(/\.[a-z]+$/,'').replaceAll('-',' ').replace(/^./,s=>s.toUpperCase())
  const outputs=ir.outputs.map(o=>({label:o.label||'Result',text:o.ref.type==='string',...(o.chart?{chart:true}:{}),...(o.tool?{tool:true,description:o.description}:{})}))
  const config={name,version,title,...(full?{full}:{}),subtitle:ir.ui.subtitle||'',input:!!ir.input,prompt:ir.ui.input||ir.prompt||'Text for the program',outputs,
    ...(ir.ui.charts?{charts:ir.ui.charts}:{}),...(ir.ui.page?{html:ir.ui.page}:{})}
  writeFileSync(join(dest,'app.json'),JSON.stringify(config))
  if(!full)writeFileSync(join(dest,'app.wasm'),wasm(ir))
  writeFileSync(join(dest,'mcp.json'),JSON.stringify({mcpServers:{[name]:{command:'node',args:[join(dest,'server.mjs')]}}},null,2)+'\n')
}

export function androidFields(engine,ir){
  const str=val=>JSON.stringify(val??'')
  const ui=ir.ui
  const values={title:ui.screen||'Tavi',subtitle:ui.subtitle,prompt:ui.input||ir.prompt||'Type or paste text',
    sample:ui.sample,action:ui.sampleButton,clear:ui.clearButton}
  const metrics=ir.outputs.filter(o=>!o.chart)
  const page=Buffer.from(ui.page||'').toString('base64').match(/.{1,16000}/g)||[]
  const charts=ui.charts||[]
  const types=['line','area','bar','scatter','pie','donut','sparkline']
  const fields=[
    'String[] chartTitles = {'+charts.map(c=>str(c.title)).join(',')+'}',
    'String[][] chartLabels = {'+charts.map(c=>'{'+c.labels.slice(0,24).map(str).join(',')+'}').join(',')+'}',
    'int[] chartTypes = {'+charts.map(c=>types.indexOf(c.kind)).join(',')+'}',
    'int[] chartSizes = {'+charts.map(c=>c.values.length).join(',')+'}',
    'boolean hasInput = '+!!ir.input,
    'String[] page = {'+page.map(str).join(',')+'}',
    ...Object.entries(values).map(([k,v])=>'String '+k+' = '+str(v)),
    'String[] labels = {'+metrics.map(o=>str(o.label)).join(',')+'}',
    'boolean[] text = {'+metrics.map(o=>o.ref.type==='string').join(',')+'}',
    'boolean[] bars = {'+metrics.map(o=>o.widget==='bar').join(',')+'}'
  ]
  const dest=join(engine,'java/world/pit/tavi')
  mkdirSync(dest,{recursive:true})
  writeFileSync(join(dest,'Fields.java'),'package world.pit.tavi;\nfinal class Fields {\n'+fields.map(f=>'    static final '+f+';').join('\n')+'\n}\n')
}

// A full-language program in the project folders. Screens go to the native shells as one HTML page, the servers get
// program.mjs, and the command gets the QuickJS engine with the program inside.
const screenShells={desktop:['desktop/app.c','tavi_html'],kde:['kde/app.cpp','tavi_html'],gnome:['gnome/app.c','tavi_html'],xfce:['xfce/app.c','tavi_html'],ios:['ios/App.swift','HTMLScreen'],pwa:['pwa/view.js','config.full'],extension:['extension/view.js','config.full'],
  android:['android/app/src/main/java/world/pit/tavi/MainActivity.java','Fields.page'],cli:['cli/main.c','TAVI_ENGINE'],api:['api/server.mjs','config.full'],mcp:['mcp/server.mjs','config.full']}
export function syncFull(dir,list,full,build,{version,name}){
  const apps=join(dir,'apps')
  if(list.includes('watch'))throw Error('A watch app has no web view, so its program has to fit the kernel. Keep the watch program in a project of its own')
  // A kit made before Tavi 0.3.8 has the GTK 3 shell for KDE, which shows a page as well.
  const shellOf=path=>path==='kde/app.cpp'&&!existsSync(join(apps,path))?'kde/app.c':path
  for(const [target,[file,token]] of Object.entries(screenShells)){
    const path=shellOf(file)
    if(list.includes(target)&&!readFileSync(join(apps,path),'utf8').includes(token))throw Error('Older shell in apps/'+path+'. Create a fresh project with tavi new '+target+' and copy that file over')
  }
  const folders=list.flatMap(t=>t==='desktop'?['desktop','desktop/macos']:['kde','gnome','xfce','ios'].includes(t)?[t]:t==='android'?['android/app/src/main']:[])
  if(folders.length){
    const ir=build.screenIR(full),code=native(ir)
    for(const folder of folders){
      writeFileSync(join(apps,folder,'kernel.c'),code)
      cpSync(join(root,'src/kernel.h'),join(apps,folder,'kernel.h'))
      if(folder.endsWith('app/src/main'))androidFields(join(apps,folder),ir)
    }
  }
  if(list.includes('cli')){
    if(full.reasons.length)console.error('Skipped apps/cli: the native engine does not have '+full.reasons.slice(0,4).join(', ')+'. Use tavi build, which puts Node inside.')
    else{
      build.commandSources(full,join(apps,'cli'))
      writeFileSync(join(apps,'cli/config.h'),'#define _GNU_SOURCE\n#define TAVI_ENGINE 1\n')
    }
  }
  if(list.includes('pwa'))build.webApp(full,join(apps,'pwa'),{project:true})
  if(list.includes('extension')){
    const dest=join(apps,'extension')
    build.webApp(full,dest,{offline:false,project:true})
    for(const name of ['sw.js','app.webmanifest'])rmSync(join(dest,name),{force:true})
    extensionManifest(dest,full.title,full.meta.ui.subtitle,version)
  }
  const {meta}=full
  for(const target of ['api','mcp'])if(list.includes(target)){
    const dest=join(apps,target)
    rmSync(join(dest,'app.wasm'),{force:true})
    writeFileSync(join(dest,'program.mjs'),build.serverModule(full))
    const ir={ui:meta.ui,input:meta.input,prompt:meta.prompt,outputs:meta.tools.map(t=>({label:t.name,ref:{type:'number'},tool:true,description:t.description})),features:meta.features}
    if(target==='api')api(dest,ir,full.file,version,name,true)
    else mcp(dest,ir,full.file,version,name,true)
  }
}
export function exportFull(full,out,build){
  build.webApp(full,join(out,'web'))
  const ir=build.screenIR(full),code=native(ir)
  for(const target of ['desktop','apple','android']){
    const dest=join(out,target),engine=target==='android'?join(dest,'app/src/main'):dest
    cpSync(join(root,'templates',target),dest,{recursive:true})
    writeFileSync(join(engine,'kernel.c'),code)
    cpSync(join(root,'src/kernel.h'),join(engine,'kernel.h'))
    if(target==='android')androidFields(engine,ir)
  }
  console.log(build.executable(full,out,{engine:'native'}).exe)
}
