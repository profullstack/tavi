import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {modules} from '../src/modules.mjs'
import {compile} from '../src/compiler.mjs'

const program='import { leaderboard } from "leaderboard"\nimport { throttle } from "throttle"\nconst text = await readText()\n'+
  'throttle({limit: 4, headroom: 1}, {"/leaderboard/": 200, "/leaderboard": 200, "/leaderboard.json": 200})\nleaderboard({name: "Draft club"}, {Words: "Most words"})\nprint("Words", text.words())\nprint("Characters", text.length)\n'
assert.deepEqual(compile(program).features,[
  {name:'throttle',options:{limit:4,headroom:1},items:[{path:'/leaderboard/',limit:200},{path:'/leaderboard',limit:200},{path:'/leaderboard.json',limit:200}]},
  {name:'leaderboard',options:{name:'Draft club'},items:[{label:'Words',title:'Most words'}]}])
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
for(const name of ['leaderboard','throttle']){
  const m=modules.find(m=>m.name===name)
  assert.equal(compile(m.example).features[0].name,name)
  for(const pkg of m.feature.vendor)assert.ok(existsSync('src/vendor/'+pkg+'/src/index.js')&&existsSync('src/vendor/'+pkg+'/LICENSE'),pkg)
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
  assert.deepEqual(readdirSync(join(api,'features')).sort(),['.keep','leaderboard.mjs','throttle.mjs'])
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
console.log('PASS • server features: leaderboard scores, ranking, pages and restart, throttle refusals, vendored packages with no install')
