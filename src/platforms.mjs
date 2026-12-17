import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,cpSync,mkdirSync,rmSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,basename} from 'node:path'
import {wasm} from './wasm.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))
export function web(dest,ir,file,init=true){
  if(init)cpSync(join(root,'templates/web'),dest,{recursive:true})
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
  const id=title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'tavi'
  writeFileSync(join(dest,'manifest.json'),JSON.stringify({manifest_version:3,name:title,version:version.replace(/[^0-9.].*$/,'')||'0.1.0',
    description:ir.ui.subtitle||title+', built with Tavi',icons:{192:'icon192.png',512:'icon512.png'},
    action:{default_title:title,default_popup:'index.html',default_icon:{192:'icon192.png'}},
    // WebAssembly needs this source in extension pages. No remote code and no permissions.
    content_security_policy:{extension_pages:"script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"},
    // Firefox requires a data collection statement. The program runs locally and collects nothing.
    // That statement needs Firefox 140 on desktop and 142 on Android.
    browser_specific_settings:{gecko:{id:id+'@tavi.pit.world',strict_min_version:'140.0',data_collection_permissions:{required:['none']}},
      gecko_android:{strict_min_version:'142.0'}}},null,2)+'\n')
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
