import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,symlinkSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {normalize} from '../src/c0mpute.mjs'
const bin=resolve('tavi'),dir=mkdtempSync(join(tmpdir(),'tavi-kit-'))
const run=(cmd,args)=>execFileSync(cmd,args,{cwd:dir,encoding:'utf8',stdio:'pipe',timeout:30000})
const tavi=(...args)=>run(bin,args)
const read=name=>readFileSync(join(dir,name),'utf8')
try{
  assert.equal(tavi('new','--list').trim().split('\n').length,10)
  tavi('install','starter','app','draft')
  assert.throws(()=>tavi('new','app','draft'))
  run('sh',['draft/apps/cli/build.sh'])
  assert.match(run('./draft/apps/cli/draft',['--sample']),/Words: 12[\s\S]*goal: 35/)
  assert.match(tavi('run','draft/packages/shared/main.tavi','--','Hello','Tavi'),/Words: 2/)
  const {exports:app}=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(join(dir,'draft/apps/pwa/app.wasm'))))
  new Uint8Array(app.memory.buffer,1024).set(Buffer.from('Hello Tavi'))
  app.evaluate(10)
  assert.deepEqual([...new Float64Array(app.memory.buffer,0,4)],[2,10,10,5])
  const edit='draft/apps/pwa/view.js',source='draft/packages/shared/main.tavi'
  const sw=read('draft/apps/pwa/sw.js')
  writeFileSync(join(dir,edit),read(edit)+'\n// custom')
  writeFileSync(join(dir,source),read(source).replace('"Draft"','"Field Notes"'))
  tavi('sync','draft')
  assert.match(read(edit),/custom$/)
  assert.notEqual(sw,read('draft/apps/pwa/sw.js'))
  for(const path of ['ios/kernel.c','desktop/kernel.c','desktop/macos/kernel.c','cli/kernel.c','android/app/src/main/java/world/pit/tavi/Fields.java','pwa/app.json'])
    assert.ok(read('draft/apps/'+path).includes(path.endsWith('.c')?[...'Field Notes'].map(c=>'\\'+c.charCodeAt(0).toString(8).padStart(3,'0')).join(''):'Field Notes'),path)
  if(process.platform!=='win32'){
    const target=join(dir,'draft/apps/cli/config.h')
    rmSync(target)
    symlinkSync(join(dir,source),target)
    assert.throws(()=>tavi('sync','draft'),/linked path/)
  }
  tavi('new','c0mpute','cloud')
  const nodes=(...args)=>tavi('-m','c0mpute','nodes','--from','cloud/sample.json',...args)
  assert.equal(nodes('--run','cloud/main.tavi'),'Workers: 2\nGPU workers: 1\nGateways: 1\n')
  assert.equal(nodes('--tsv'),normalize(JSON.parse(nodes('--json'))).tsv)
  assert.throws(()=>nodes('--json','--tsv'))
  assert.throws(()=>normalize({nodes:[null]}))
  assert.equal(normalize({nodes:[]}).tsv,'')
  console.log('PASS • shared UI, CLI, Wasm, sync, safe regeneration and c0mpute snapshots')
}finally{rmSync(dir,{recursive:true,force:true})}
