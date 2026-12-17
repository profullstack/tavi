// The browser extension starter: a Manifest V3 package whose popup runs the shared program.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
const bin=resolve('tavi'),dir=mkdtempSync(join(tmpdir(),'tavi-ext-'))
const tavi=(...args)=>execFileSync(bin,args,{cwd:dir,encoding:'utf8',stdio:'pipe',timeout:30000})
try{
  tavi('new','extension','clip')
  const app=join(dir,'clip/apps/extension'),read=name=>readFileSync(join(app,name),'utf8')
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'clip/tavi.json'),'utf8')).targets,['extension'])
  const manifest=JSON.parse(read('manifest.json'))
  assert.equal(manifest.manifest_version,3)
  assert.match(manifest.version,/^\d+(\.\d+){0,3}$/)
  assert.equal(manifest.action.default_popup,'index.html')
  assert.match(manifest.content_security_policy.extension_pages,/'wasm-unsafe-eval'/)
  assert.match(manifest.browser_specific_settings.gecko.id,/^[a-z0-9-]+@tavi\.pit\.world$/)
  assert.ok(!('permissions' in manifest)&&!('host_permissions' in manifest))
  // Every file the manifest and the page name is in the package. Nothing is fetched from elsewhere.
  for(const name of [manifest.action.default_popup,...Object.values(manifest.icons),'view.js','app.wasm','app.json'])assert.ok(existsSync(join(app,name)),name)
  assert.ok(!existsSync(join(app,'sw.js'))&&!existsSync(join(app,'app.webmanifest')))
  const page=read('index.html')
  assert.ok(!/<script(?![^>]*\ssrc=)/.test(page),'no inline script')
  assert.ok(!/(?:src|href)="https?:/.test(page)&&!/https?:\/\//.test(read('view.js')))
  assert.ok(page.includes('html{width:380px}')&&!page.includes('app.webmanifest'))
  assert.match(read('view.js'),/location\.protocol\.startsWith\('http'\)/)
  const run=text=>{
    const {exports:x}=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(join(app,'app.wasm'))))
    new Uint8Array(x.memory.buffer,1024).set(Buffer.from(text))
    x.evaluate(Buffer.byteLength(text))
    return [...new Float64Array(x.memory.buffer,0,4)]
  }
  assert.deepEqual(run('Hello Tavi'),[2,10,10,5])
  // Sync rebuilds the program and the manifest from the shared source and the project version.
  const source=join(dir,'clip/packages/shared/main.tavi')
  writeFileSync(source,readFileSync(source,'utf8').replace(/screen\("[^"]*"/,'screen("Clip Count"'))
  const config=join(dir,'clip/tavi.json')
  writeFileSync(config,readFileSync(config,'utf8').replace('"0.1.0"','"1.4.0-beta"'))
  assert.match(tavi('sync','clip'),/Synced extension/)
  const next=JSON.parse(read('manifest.json'))
  assert.equal(next.name,'Clip Count')
  assert.equal(next.version,'1.4.0')
  assert.equal(next.browser_specific_settings.gecko.id,'clip-count@tavi.pit.world')
  assert.equal(readdirSync(app).sort().join(),'app.json,app.wasm,icon.svg,icon192.png,icon512.png,index.html,manifest.json,view.js')
  console.log('PASS • browser extension starter, Manifest V3 package, offline popup program and sync')
}finally{rmSync(dir,{recursive:true,force:true})}
