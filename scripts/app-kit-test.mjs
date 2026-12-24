import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,symlinkSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {normalize} from '../src/c0mpute.mjs'
const bin=resolve('tavi'),dir=mkdtempSync(join(tmpdir(),'tavi-kit-'))
const run=(cmd,args)=>execFileSync(cmd,args,{cwd:dir,encoding:'utf8',stdio:'pipe',timeout:30000})
const tavi=(...args)=>run(bin,args)
const read=name=>readFileSync(join(dir,name),'utf8')
try{
  assert.equal(tavi('new','--list').trim().split('\n').length,18)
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
  for(const path of ['ios/kernel.c','desktop/kernel.c','desktop/macos/kernel.c','kde/kernel.c','gnome/kernel.c','xfce/kernel.c','cli/kernel.c','api/app.json','mcp/app.json','android/app/src/main/java/world/pit/tavi/Fields.java','pwa/app.json'])
    assert.ok(read('draft/apps/'+path).includes(path.endsWith('.c')?[...'Field Notes'].map(c=>'\\'+c.charCodeAt(0).toString(8).padStart(3,'0')).join(''):'Field Notes'),path)
  // The API target answers the same numbers as every other surface, from the same Wasm program.
  const service=await import(pathToFileURL(join(dir,'draft/apps/api/server.mjs')).href)
  assert.deepEqual(service.run('Hello Tavi').outputs.map(o=>o.value),[2,10,10,5])
  await new Promise(done=>service.server.listen(0,'127.0.0.1',done))
  try{
    const url='http://127.0.0.1:'+service.server.address().port
    const post=(body,type)=>fetch(url+'/run',{method:'POST',headers:{'content-type':type},body})
    assert.deepEqual((await (await post('{"input":"Hello Tavi"}','application/json')).json()).outputs[0],{label:'Words',value:2})
    assert.equal((await (await post('one two three','text/plain')).json()).outputs[0].value,3)
    assert.equal((await post('{bad','application/json')).status,400)
    assert.equal((await post('{"input":5}','application/json')).status,400)
    assert.equal((await post('a'.repeat(70000),'text/plain')).status,413)
    assert.equal((await fetch(url+'/run')).status,405)
    assert.deepEqual(await (await fetch(url+'/health')).json(),{ok:true})
    const doc=await (await fetch(url+'/openapi.json')).json()
    assert.equal(doc.openapi,'3.1.0')
    assert.equal(doc.info.title,'Field Notes API')
    assert.ok(doc.paths['/run'].post)
  }finally{service.server.close()}
  // The MCP target: a stdio server over the same program, with a run tool.
  const messages=[{id:1,method:'initialize',params:{}},{method:'notifications/initialized'},{id:2,method:'tools/list'},
    {id:3,method:'tools/call',params:{name:'run',arguments:{input:'Hello Tavi'}}},{id:4,method:'tools/call',params:{name:'missing',arguments:{input:'x'}}}]
  const answers=execFileSync(process.execPath,[join(dir,'draft/apps/mcp/server.mjs')],{encoding:'utf8',input:messages.map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n')+'\nnot json\n'})
    .trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(answers.length,5)
  assert.equal(answers[0].result.serverInfo.name,'draft')
  assert.deepEqual(answers[1].result.tools.map(t=>t.name),['run'])
  assert.equal(answers[2].result.content[0].text,'Words: 2\nCharacters: 10\nUTF-8 bytes: 10\n200 character goal: 5')
  assert.deepEqual(answers[2].result.structuredContent.outputs.map(o=>o.value),[2,10,10,5])
  assert.equal(answers[3].result.isError,true)
  assert.equal(answers[4].error.code,-32700)
  assert.equal(JSON.parse(read('draft/apps/mcp/mcp.json')).mcpServers.draft.args[0],join(dir,'draft/apps/mcp/server.mjs'))
  // KDE, GNOME and Xfce: each desktop's own toolkit, and a launcher per session.
  for(const [name,session,shell,toolkit,library] of [['kde','KDE','app.cpp','<QApplication>','Qt6Widgets'],['gnome','GNOME','app.c','<adwaita.h>','libadwaita-1'],['xfce','XFCE','app.c','gtk_window_new(int)','libgtk-3.so.0']]){
    const id='draft-'+name
    assert.match(read('draft/apps/'+name+'/'+id+'.desktop'),new RegExp('OnlyShowIn='+session+';[\\s\\S]*StartupWMClass='+id))
    assert.ok(read('draft/apps/'+name+'/'+shell).includes(toolkit))
    assert.ok(read('draft/apps/'+name+'/build.sh').includes(library))
    for(const file of ['build.sh','install.sh',id+'.desktop'])assert.doesNotMatch(read('draft/apps/'+name+'/'+file),/__[A-Z]+__/)
    assert.ok(read('draft/apps/'+name+'/install.sh').includes('id='+id))
    assert.ok(read('draft/apps/'+name+'/'+shell).includes('TAVI_APP_ID'))
  }
  assert.ok(!existsSync(join(dir,'draft/apps/kde/app.c')))
  // A kit from before 0.3.8 has the GTK 3 shell in apps/kde/app.c. Charts still sync there.
  tavi('new','kde','older')
  rmSync(join(dir,'older/apps/kde/app.cpp'))
  writeFileSync(join(dir,'older/apps/kde/app.c'),readFileSync(resolve('templates/desktop/app.c')))
  writeFileSync(join(dir,'older/packages/shared/main.tavi'),readFileSync(resolve('modules/charts/example.tavi')))
  tavi('sync','older')
  tavi('new','api','service')
  assert.deepEqual(JSON.parse(read('service/tavi.json')).targets,['api'])
  tavi('new','xfce','shell')
  assert.deepEqual(JSON.parse(read('shell/tavi.json')).targets,['xfce'])
  if(process.platform==='linux'&&existsSync('/usr/lib/x86_64-linux-gnu/libgtk-3.so.0')){
    run('sh',['shell/apps/xfce/build.sh'])
    const home=join(dir,'home')
    execFileSync('sh',['shell/apps/xfce/install.sh'],{cwd:dir,encoding:'utf8',env:{...process.env,HOME:home,XDG_BIN_HOME:'',XDG_DATA_HOME:'',XDG_CURRENT_DESKTOP:'XFCE'}})
    assert.match(read('home/.local/share/applications/shell-xfce.desktop'),/Exec=.*home\/\.local\/bin\/shell-xfce/)
    execFileSync('sh',['shell/apps/xfce/install.sh','--remove'],{cwd:dir,encoding:'utf8',env:{...process.env,HOME:home,XDG_BIN_HOME:'',XDG_DATA_HOME:''}})
    assert.ok(!existsSync(join(home,'.local/bin/shell-xfce')))
  }
  // The Qt and libadwaita shells compile, and print the shared program's results, where those libraries are installed.
  // The GTK 4 run needs a display. Qt has an offscreen one.
  const has=(...args)=>{try{execFileSync('pkg-config',args,{stdio:'ignore'});return true}catch{return false}}
  if(process.platform==='linux')for(const [name,installed,display] of [['kde',has('--exists','Qt6Widgets'),true],['gnome',has('--atleast-version=1.4','libadwaita-1'),!!process.env.DISPLAY]]){
    if(!installed)continue
    run('sh',['draft/apps/'+name+'/build.sh'])
    if(display)assert.equal(execFileSync(join(dir,'draft/apps',name,'draft-'+name),['--smoke'],{encoding:'utf8',env:{...process.env,...(name==='kde'?{QT_QPA_PLATFORM:'offscreen'}:{})}}),
      'Words    3\nCharacters    9\nUTF-8 bytes    12\n200 character goal    4.5%\n')
  }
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
  console.log('PASS • shared UI, CLI, Wasm, API, MCP, Linux sessions, sync, safe regeneration and c0mpute snapshots')
}finally{rmSync(dir,{recursive:true,force:true})}
