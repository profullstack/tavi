import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync,readdirSync,statSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {modules} from '../src/modules.mjs'
import {compile} from '../src/compiler.mjs'

const program='import { leaderboard } from "leaderboard"\nimport { throttle } from "throttle"\nconst text = await readText()\n'+
  'throttle({limit: 4, headroom: 1}, {"/leaderboard/": 200, "/leaderboard": 200, "/leaderboard.json": 200})\nleaderboard({name: "Draft club"}, {Words: "Most words"})\nprint("Words", text.words())\nprint("Characters", text.length)\n'
assert.deepEqual(compile(program).features,[
  {name:'throttle-tavi',options:{limit:4,headroom:1},items:[{path:'/leaderboard/',limit:200},{path:'/leaderboard',limit:200},{path:'/leaderboard.json',limit:200}]},
  {name:'leaderboard-tavi',options:{name:'Draft club'},items:[{label:'Words',title:'Most words'}]}])
// Without a list every printed number is a board.
assert.deepEqual(compile('import { leaderboard } from "@profullstack/leaderboard"\nleaderboard()\nprint("A", 1)\nprint("B", 2)').features[0].items,[{label:'A',title:'A'},{label:'B',title:'B'}])
assert.deepEqual(compile('print(1)').features,[])
for(const [source,message] of [
  ['import { leaderboard } from "leaderboard"\nleaderboard({}, {Score: "Top"})\nprint("Words", 1)',/No printed number is labeled Score\. Use Words/],
  ['import { leaderboard } from "leaderboard"\nleaderboard({color: "red"})\nprint("A", 1)',/Unknown leaderboard setting color/],
  ['import { leaderboard } from "leaderboard"\nleaderboard({path: "board"})\nprint("A", 1)',/path such as/],
  ['import { leaderboard } from "leaderboard"\nleaderboard()\nleaderboard()\nprint("A", 1)',/Only one leaderboard/],
  ['import { throttle } from "throttle"\nthrottle({limit: "many"})\nprint(1)',/Use a number for limit/],
  ['import { throttle } from "throttle"\nthrottle({limit: 0})\nprint(1)',/positive number for limit/],
  ['import { throttle } from "throttle"\nthrottle({}, {run: 5})\nprint(1)',/path and a positive limit/]])
  assert.throws(()=>compile(source),message)
for(const name of ['leaderboard-tavi','throttle-tavi','auth-system-tavi']){
  const m=modules.find(m=>m.name===name)
  assert.equal(compile(m.example).features[0].name,name)
  // Every vendored package carries its license: the file, or the license its package.json states when upstream ships no file.
  for(const pkg of m.feature.vendor)assert.ok(existsSync('src/vendor/'+pkg+'/src/index.js')&&(existsSync('src/vendor/'+pkg+'/LICENSE')||JSON.parse(readFileSync('src/vendor/'+pkg+'/package.json','utf8')).license==='MIT'),pkg)
  assert.ok(existsSync('templates/api-features/'+name+'.mjs'))
}

const root=mkdtempSync(join(tmpdir(),'tavi-features-'))
const tavi=(...args)=>execFileSync(resolve('tavi'),args,{cwd:join(root,'club'),encoding:'utf8',stdio:'pipe'})
let child
try{
  execFileSync(resolve('tavi'),['new','api','club'],{cwd:root,stdio:'pipe'})
  const api=join(root,'club/apps/api')
  // A program without features gets empty folders and no feature list.
  assert.deepEqual(readdirSync(join(api,'features')),['.keep'])
  assert.equal(JSON.parse(readFileSync(join(api,'app.json'),'utf8')).features,undefined)
  writeFileSync(join(root,'club/packages/shared/main.tavi'),program)
  tavi('sync')
  assert.deepEqual(readdirSync(join(api,'features')).sort(),['.keep','_shared.mjs','leaderboard-tavi.mjs','throttle-tavi.mjs'])
  assert.deepEqual(readdirSync(join(api,'vendor')).sort(),['.keep','keys','leaderboard','throttle','x402-gateway'])
  // No bare package import is left: the target runs with no npm install.
  const sources=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?sources(join(dir,e.name)):e.name.endsWith('.js')?[join(dir,e.name)]:[])
  for(const file of sources(join(api,'vendor')))
    assert.ok(!/from\s*['"]@profullstack\//.test(readFileSync(file,'utf8').replace(/^\s*(\/\/|\*).*$/gm,'')),file)
  const start=async()=>{
    child=spawn(process.execPath,['server.mjs'],{cwd:api,env:{...process.env,PORT:'0',TAVI_DATA_DIR:join(root,'data')},stdio:['ignore','pipe','inherit']})
    const [line]=await once(child.stdout,'data')
    return /http:\/\/[\d.]+:\d+/.exec(String(line))[0]
  }
  const stop=async()=>{child.kill();await once(child,'exit')}
  let url=await start()
  const run=(input,player)=>fetch(url+'/run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({input,player,name:player&&'Ms '+player})})
  const first=await (await run('one two three','alice')).json()
  assert.deepEqual(first.outputs,[{label:'Words',value:3},{label:'Characters',value:13}])
  assert.deepEqual(first.leaderboard.recorded,{words:3})
  assert.equal((await (await run('four five','alice')).json()).leaderboard.player,'alice')
  await run('six','bob')
  // A run with no player, or a malformed one, is not scored.
  assert.equal((await (await run('seven eight nine ten','../x')).json()).leaderboard,undefined)
  // The fifth request in the window is refused. Health stays open.
  const refused=await run('x')
  assert.equal(refused.status,429)
  assert.ok(Number(refused.headers.get('retry-after'))>0)
  assert.equal((await fetch(url+'/health')).status,200)
  const board=async()=>(await (await fetch(url+'/leaderboard/words.json?period=all')).json()).rows.map(r=>[r.rank,r.name,r.value])
  assert.deepEqual(await board(),[[1,'Ms alice',5],[2,'Ms bob',1]])
  for(const [path,type] of [['/leaderboard','text/html'],['/leaderboard.json','application/json'],['/leaderboard/embed.js','javascript'],['/leaderboard/words.xml','xml'],['/leaderboard/u/alice','text/html']]){
    const reply=await fetch(url+path)
    assert.equal(reply.status,200,path)
    assert.ok(reply.headers.get('content-type').includes(type),path)
  }
  // Scores are on disk: a restart keeps them.
  await stop()
  url=await start()
  assert.deepEqual(await board(),[[1,'Ms alice',5],[2,'Ms bob',1]])
  await stop()
  // Removing the features from the program removes them from the target.
  writeFileSync(join(root,'club/packages/shared/main.tavi'),'print("Words", 1)\n')
  tavi('sync')
  assert.deepEqual(readdirSync(join(api,'vendor')),['.keep'])
  assert.equal(JSON.parse(readFileSync(join(api,'app.json'),'utf8')).features,undefined)
}finally{
  child?.kill()
  rmSync(root,{recursive:true,force:true})
}
// Accounts: @profullstack/auth-system in front of the program, and the leaderboard ranking accounts.
assert.deepEqual(compile('import { auth } from "@profullstack/auth-system"\nauth({protect: true})\nprint("A", 1)').features,[{name:'auth-system-tavi',options:{protect:true},items:[]}])
for(const [source,message] of [['auth({minLength: 4})',/minLength from 8/],['auth({path: "auth"})',/path such as/],['auth({color: 1})',/Unknown auth setting color/],['auth({}, {a: 1})',/one argument/]])
  assert.throws(()=>compile('import { auth } from "auth-system-tavi"\n'+source+'\nprint("A", 1)'),message)
{
  const root=mkdtempSync(join(tmpdir(),'tavi-auth-'))
  let child
  try{
    execFileSync(resolve('tavi'),['new','api','club'],{cwd:root,stdio:'pipe'})
    const api=join(root,'club/apps/api')
    writeFileSync(join(root,'club/packages/shared/main.tavi'),'import { auth } from "auth-system-tavi"\nimport { leaderboard } from "leaderboard-tavi"\nconst text = await readText()\nauth({protect: true})\nleaderboard({}, {Words: "Most words"})\nprint("Words", text.words())\n')
    execFileSync(resolve('tavi'),['sync'],{cwd:join(root,'club'),stdio:'pipe'})
    assert.deepEqual(readdirSync(join(api,'vendor')).sort(),['.keep','auth-system','bcryptjs','jsonwebtoken','leaderboard','uuid'])
    const start=async()=>{
      child=spawn(process.execPath,['server.mjs'],{cwd:api,env:{...process.env,PORT:'0',TAVI_DATA_DIR:join(root,'data'),AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''},stdio:['ignore','pipe','inherit']})
      const [line]=await once(child.stdout,'data')
      return /http:\/\/[\d.]+:\d+/.exec(String(line))[0]
    }
    const stop=async()=>{child.kill();await once(child,'exit')}
    let url=await start()
    const post=(path,body,token)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
    assert.equal((await post('/run',{input:'a b'})).status,401)
    assert.equal((await post('/auth/register',{email:'a@example.com',password:'short'})).status,400)
    assert.equal((await post('/auth/register',{email:'not-an-address',password:'Correct-Horse-9'})).status,400)
    const made=await post('/auth/register',{email:'Ada@Example.com',password:'Correct-Horse-9',name:'Ada'})
    assert.equal(made.status,201)
    const account=await made.json()
    assert.equal(account.user.password,undefined)
    assert.equal(account.user.profile.name,'Ada')
    assert.equal((await post('/auth/register',{email:'ada@example.com',password:'Correct-Horse-9'})).status,409)
    assert.equal((await post('/auth/login',{email:'ada@example.com',password:'Wrong-Horse-9'})).status,401)
    const {tokens}=await (await post('/auth/login',{email:'ada@example.com',password:'Correct-Horse-9'})).json()
    // The password is stored as a bcrypt hash, and the secret file is private.
    const {DatabaseSync}=await import('node:sqlite')
    const db=new DatabaseSync(join(root,'data/auth.sqlite'),{readOnly:true})
    assert.match(JSON.parse(db.prepare('SELECT data FROM auth_users').get().data).password,/^\$2[aby]\$10\$/)
    db.close()
    assert.equal(statSync(join(root,'data/auth-secret')).mode&0o777,0o600)
    const me=()=>fetch(url+'/auth/me',{headers:{authorization:'Bearer '+tokens.accessToken}})
    assert.equal((await (await me()).json()).user.email,'Ada@Example.com')
    assert.equal((await fetch(url+'/auth/me',{headers:{authorization:'Bearer '+tokens.accessToken+'x'}})).status,401)
    // A signed-in run is scored for the account. The player a caller types is ignored.
    const ran=await (await post('/run',{input:'one two three',player:'mallory',name:'Mallory'},tokens.accessToken)).json()
    assert.equal(ran.leaderboard.player,account.user.id)
    assert.deepEqual((await (await fetch(url+'/leaderboard/words.json?period=all')).json()).rows.map(r=>[r.name,r.value]),[['Ada',3]])
    assert.equal((await post('/auth/profile',{profile:{name:'Ada L'}},tokens.accessToken)).status,200)
    assert.equal((await post('/auth/password/reset',{email:'ada@example.com'})).status,501)
    assert.equal((await post('/auth/nothing',{})).status,404)
    const fresh=await (await post('/auth/refresh',{refreshToken:tokens.refreshToken})).json()
    assert.ok(fresh.tokens.accessToken)
    // Accounts and sign-ins are on disk: a restart keeps both.
    await stop()
    url=await start()
    assert.equal((await me()).status,200)
    assert.equal((await post('/auth/logout',{refreshToken:tokens.refreshToken},tokens.accessToken)).status,200)
    assert.equal((await me()).status,401)
    assert.equal((await post('/auth/refresh',{refreshToken:tokens.refreshToken})).status,401)
    // A new password signs the old one out of future logins.
    const again=await (await post('/auth/login',{email:'ada@example.com',password:'Correct-Horse-9'})).json()
    assert.equal((await post('/auth/password',{currentPassword:'Correct-Horse-9',newPassword:'Better-Horse-10'},again.tokens.accessToken)).status,200)
    assert.equal((await post('/auth/login',{email:'ada@example.com',password:'Correct-Horse-9'})).status,401)
    assert.equal((await post('/auth/login',{email:'ada@example.com',password:'Better-Horse-10'})).status,200)
    await stop()
  }finally{
    child?.kill()
    rmSync(root,{recursive:true,force:true})
  }
}
// Each further feature keeps its own test beside its adapter.
for(const file of readdirSync('scripts/features').filter(name=>name.endsWith('-test.mjs')).sort())await import('./features/'+file)
console.log('PASS • server features: leaderboard scores, ranking, pages and restart, throttle refusals, accounts with sign-in, sign-out and protected runs, vendored packages with no install')
