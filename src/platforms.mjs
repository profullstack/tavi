import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,cpSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,basename} from 'node:path'
import {wasm} from './wasm.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))
export function web(dest,ir,file,init=true){
  if(init)cpSync(join(root,'templates/web'),dest,{recursive:true})
  const config={ui:ir.ui,bars:ir.outputs.map(o=>o.widget==='bar'),textFields:ir.outputs.map(o=>o.ref.type==='string'),prompt:ir.prompt,
    labels:ir.outputs.map(x=>x.label||'Result'),input:ir.input,
    title:ir.ui.screen||basename(file,'.tavi').replaceAll('-',' ').replace(/^./,s=>s.toUpperCase())}
  writeFileSync(join(dest,'app.json'),JSON.stringify(config))
  writeFileSync(join(dest,'app.wasm'),wasm(ir))
  const icons=[192,512].map(s=>({src:'icon'+s+'.png',sizes:s+'x'+s,type:'image/png'}))
  writeFileSync(join(dest,'app.webmanifest'),JSON.stringify({name:config.title,short_name:config.title,start_url:'./',scope:'./',display:'standalone',theme_color:'#172722',background_color:'#f3f5ef',icons}))
  const hash=createHash('sha256')
  for(const path of ['app.wasm','app.json','app.webmanifest','view.js','index.html','icon192.png','icon512.png'])hash.update(readFileSync(join(dest,path)))
  const source=readFileSync(join(root,'templates/web/sw.js'),'utf8')
  writeFileSync(join(dest,'sw.js'),source.replace('__VERSION__',hash.update(source).digest('hex')))
}

export function androidFields(engine,ir){
  const str=val=>JSON.stringify(val??'')
  const ui=ir.ui
  const values={title:ui.screen||'Tavi',subtitle:ui.subtitle,prompt:ui.input||ir.prompt||'Type or paste text',
    sample:ui.sample,action:ui.sampleButton,clear:ui.clearButton}
  const page=Buffer.from(ui.page||'').toString('base64').match(/.{1,16000}/g)||[]
  const fields=[
    'String[] page = {'+page.map(str).join(',')+'}',
    ...Object.entries(values).map(([k,v])=>'String '+k+' = '+str(v)),
    'String[] labels = {'+ir.outputs.map(o=>str(o.label)).join(',')+'}',
    'boolean[] text = {'+ir.outputs.map(o=>o.ref.type==='string').join(',')+'}',
    'boolean[] bars = {'+ir.outputs.map(o=>o.widget==='bar').join(',')+'}'
  ]
  const dest=join(engine,'java/world/pit/tavi')
  mkdirSync(dest,{recursive:true})
  writeFileSync(join(dest,'Fields.java'),'package world.pit.tavi;\nfinal class Fields {\n'+fields.map(f=>'    static final '+f+';').join('\n')+'\n}\n')
}
