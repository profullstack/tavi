// The credits feature on the real generated server: node scripts/features/redeem-credits-tavi-test.mjs
import assert from 'node:assert/strict'
import {request as httpRequest} from 'node:http'
import {spawnSync} from 'node:child_process'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'
import {withServer} from './_harness.mjs'
import {modules} from '../../src/modules.mjs'
import {compile} from '../../src/compiler.mjs'

const name='redeem-credits-tavi'
const pkg=modules.find(m=>m.name===name)
assert.equal(compile(pkg.example).features.find(f=>f.name===name).options.perRun,1)
assert.deepEqual(compile('import { credits } from "@profullstack/redeem-credits"\ncredits({perRun: 2})\nprint("A", 1)').features,[{name,options:{perRun:2},items:{}}])
for(const [source,message] of [['credits({perRun: 0})',/positive number for perRun/],['credits({grant: "5"})',/Use a number for grant/],['credits({color: 1})',/Unknown credits setting color/],['credits({}, {a: 1})',/one argument/],['credits()\ncredits()',/Only one credits/]])
  assert.throws(()=>compile('import { credits } from "redeem-credits-tavi"\n'+source+'\nprint("A", 1)'),message)
// The vendored package is the published file, with its license.
for(const folder of pkg.feature.vendor)assert.ok(existsSync('src/vendor/'+folder+'/src/index.js')&&existsSync('src/vendor/'+folder+'/LICENSE'),folder)
assert.equal(JSON.parse(readFileSync('src/vendor/redeem-credits/package.json','utf8')).version,pkg.upstream['@profullstack/redeem-credits'])

// Made for this test only and never printed.
const admin=randomBytes(24).toString('hex')
const env={TAVI_ADMIN_TOKEN:admin,AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''}
const program=settings=>'import { auth } from "auth-system-tavi"\nimport { credits } from "redeem-credits-tavi"\nconst text = await readText()\ncredits('+settings+')\nauth()\nprint("Words", text.words())\n'
const as=token=>({authorization:'Bearer '+token})
const message=async reply=>(await reply.json()).error.message

// A run costs 2 credits and each account starts with 3.
await withServer(program('{perRun: 2, grant: 3}'),env,async server=>{
  assert.deepEqual(readdirSync(join(server.api,'vendor')).sort(),['.keep','auth-system','bcryptjs','jsonwebtoken','redeem-credits','uuid'])
  const account=async email=>{
    const made=await server.post('/auth/register',{email,password:'Correct-Horse-9'})
    assert.equal(made.status,201)
    const {user,tokens}=await made.json()
    return {id:user.id,token:tokens.accessToken}
  }
  const balance=async who=>{
    const reply=await server.get('/credits',as(who.token))
    assert.equal(reply.status,200)
    return (await reply.json()).balance
  }
  const run=(who,input='one two three')=>server.post('/run',{input},who?as(who.token):{})
  const mint=async body=>{
    const reply=await server.post('/credits/mint',body,as(admin))
    assert.equal(reply.status,201)
    return (await reply.json()).codes
  }
  const redeem=(who,code)=>server.post('/credits/redeem',{code},as(who.token))

  // Nothing works without signing in.
  assert.equal((await server.get('/credits')).status,401)
  assert.equal((await server.post('/credits/redeem',{code:'CR-0000-0000-0000-0000'})).status,401)
  const anonymous=await run(null)
  assert.equal(anonymous.status,401)
  assert.equal((await server.get('/credits/nothing')).status,404)

  // The first-seen grant is given once.
  const ada=await account('ada@example.com'),bob=await account('bob@example.com')
  const first=await (await server.get('/credits',as(ada.token))).json()
  assert.deepEqual(first,{account:ada.id,balance:3,perRun:2})
  assert.equal(await balance(ada),3)

  // Minting is for the owner. A signed-in account is not the owner.
  for(const headers of [{},as(ada.token),as(admin+'x')]){
    assert.equal((await server.post('/credits/mint',{credits:5},headers)).status,403)
    assert.equal((await server.post('/credits/grant',{account:ada.id,credits:5},headers)).status,403)
  }
  for(const bad of [{},{credits:0},{credits:'5'},{credits:5,count:101},{credits:5,months:2},{credits:5,monthly:true,months:0},{credits:5,uses:1.5},{credits:5,expires:'yesterday'},{credits:5,expires:Date.now()-1000},{credits:5,label:''}])
    assert.equal((await server.post('/credits/mint',bad,as(admin))).status,400,JSON.stringify(bad))
  const [five]=await mint({credits:5,label:'Welcome pack'})
  assert.match(five.code,/^CR(-[0-9A-HJKMNP-TV-Z]{4}){4}$/)
  assert.deepEqual({...five,code:'',id:''},{code:'',id:'',label:'Welcome pack',credits:5,monthly:false,months:null,uses:1,expires:null})

  // Redeem, typed loosely. A second try, an unknown code and a missing code are refused.
  const redeemed=await redeem(ada,' '+five.code.toLowerCase().replaceAll('-',' '))
  assert.equal(redeemed.status,200)
  assert.deepEqual(await redeemed.json(),{redeemed:{credits:5,monthly:false,months:null},balance:8})
  const again=await redeem(ada,five.code)
  assert.equal(again.status,409)
  assert.match(await message(again),/already redeemed/)
  const usedUp=await redeem(bob,five.code)
  assert.equal(usedUp.status,409)
  assert.match(await message(usedUp),/used up/)
  assert.equal((await redeem(ada,'CR-0000-0000-0000-0000')).status,404)
  assert.equal((await redeem(ada,'nonsense')).status,404)
  assert.equal((await server.post('/credits/redeem',{},as(ada.token))).status,400)
  assert.equal((await server.post('/credits/redeem',[],as(ada.token))).status,400)
  assert.equal(await balance(ada),8)

  // Several codes at once, monthly, shared by two accounts, with an expiry.
  const expires=new Date(Date.now()+86400000).toISOString()
  const monthly=await mint({credits:4,monthly:true,months:2,count:3,uses:2,expires})
  assert.equal(new Set(monthly.map(c=>c.code)).size,3)
  assert.deepEqual({...monthly[0],code:'',id:''},{code:'',id:'',label:'4 credits/month',credits:4,monthly:true,months:2,uses:2,expires})
  assert.deepEqual(await (await redeem(bob,monthly[0].code)).json(),{redeemed:{credits:4,monthly:true,months:2},balance:7})
  // A code that expires is refused afterwards.
  const [brief]=await mint({credits:9,expires:Date.now()+1200})
  await sleep(1300)
  const late=await redeem(ada,brief.code)
  assert.equal(late.status,410)
  assert.match(await message(late),/expired/)

  // Codes are stored as hashes only.
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(join(server.data,'credits.sqlite'),{readOnly:true})
  const stored=db.prepare('SELECT * FROM credit_codes').all()
  assert.equal(stored.length,5)
  for(const row of stored)assert.match(row.hash,/^[0-9a-f]{64}$/)
  assert.ok(!JSON.stringify(stored).includes(five.code)&&!JSON.stringify(stored).includes(five.code.replaceAll('-','')))
  db.close()

  // A paid run. Ada has 8.
  const paid=await run(ada)
  assert.equal(paid.status,200)
  const result=await paid.json()
  assert.deepEqual(result.outputs,[{label:'Words',value:3}])
  assert.deepEqual(result.credits,{spent:2,balance:6})
  // A run that fails is not charged, and the next run still goes through.
  assert.equal((await fetch(server.url+'/run',{method:'POST',headers:{'content-type':'application/json',...as(ada.token)},body:'{'})).status,400)
  assert.equal(await balance(ada),6)
  assert.deepEqual((await (await run(ada)).json()).credits,{spent:2,balance:4})
  assert.deepEqual((await (await run(ada)).json()).credits,{spent:2,balance:2})
  // That failed run still holds 2 credits for a few seconds, so wait for the hold to end before the last run.
  await sleep(15500)
  assert.deepEqual((await (await run(ada)).json()).credits,{spent:2,balance:0})
  // Out of credits.
  const out=await run(ada)
  assert.equal(out.status,402)
  const why=await out.json()
  assert.equal(why.error.status,402)
  assert.match(why.error.message,/A run costs 2 credits and the balance is 0 credits\./)
  assert.equal(await balance(ada),0)

  // The owner gives credits to an account id.
  for(const bad of [{credits:5},{account:'',credits:5},{account:ada.id,credits:-1},{account:'a b',credits:5}])
    assert.equal((await server.post('/credits/grant',bad,as(admin))).status,400,JSON.stringify(bad))
  const granted=await server.post('/credits/grant',{account:ada.id,credits:5},as(admin))
  assert.equal(granted.status,200)
  assert.deepEqual(await granted.json(),{account:ada.id,granted:5,balance:5})

  // Eight runs at once with 5 credits: two are paid, six are refused, and the balance stays above zero.
  const burst=await Promise.all(Array.from({length:8},()=>run(ada)))
  assert.deepEqual(burst.map(r=>r.status).sort(),[200,200,402,402,402,402,402,402])
  const charged=(await Promise.all(burst.filter(r=>r.status===200).map(r=>r.json()))).map(r=>r.credits.balance).sort()
  assert.deepEqual(charged,[1,3])
  assert.equal(await balance(ada),1)
  assert.equal((await run(ada)).status,402)
  // Bob is not affected by Ada's runs. He has 7: three runs, then 1 left.
  const bobs=await Promise.all(Array.from({length:5},()=>run(bob)))
  assert.deepEqual(bobs.map(r=>r.status).sort(),[200,200,200,402,402])
  assert.equal(await balance(bob),1)

  // A run whose body arrives after its hold ended, when another run took the credits in between:
  // it is not charged, its result is withheld, and the balance is not below zero.
  await server.post('/credits/grant',{account:bob.id,credits:1},as(admin))
  const slow=await new Promise((resolve,reject)=>{
    const body=JSON.stringify({input:'slow words'})
    const req=httpRequest(server.url+'/run',{method:'POST',headers:{'content-type':'application/json','content-length':Buffer.byteLength(body),...as(bob.token)}},res=>{
      let text=''
      res.on('data',chunk=>text+=chunk).on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}))
    })
    req.on('error',reject)
    req.flushHeaders()
    ;(async()=>{
      await sleep(500)
      // While the slow run holds the 2 credits, a second run is refused and says so.
      const held=await run(bob)
      assert.equal(held.status,402)
      assert.match(await message(held),/Runs in progress hold 2 credits/)
      await sleep(15500)
      assert.deepEqual((await (await run(bob)).json()).credits,{spent:2,balance:0})
      req.end(body)
    })().catch(reject)
  })
  assert.equal(slow.status,402)
  assert.match(slow.body.error.message,/was not charged and its result is withheld\. A run costs 2 credits and the balance is 0 credits\./)
  assert.equal(slow.body.outputs,undefined)
  assert.equal(await balance(bob),0)

  // Balances, codes and the first-seen grant are on disk: a restart keeps them and gives nothing twice.
  await server.restart()
  assert.equal(await balance(ada),1)
  assert.equal(await balance(bob),0)
  assert.equal((await redeem(bob,monthly[0].code)).status,409)
  assert.deepEqual(await (await redeem(ada,monthly[1].code)).json(),{redeemed:{credits:4,monthly:true,months:2},balance:5})
  assert.deepEqual((await (await run(ada)).json()).credits,{spent:2,balance:3})
  // The credits file does not carry the owner token.
  assert.ok(!readFileSync(join(server.data,'credits.sqlite')).includes(admin))
})

// Without the auth feature every credits route and every run says what is missing.
await withServer('import { credits } from "redeem-credits-tavi"\nconst text = await readText()\ncredits({perRun: 1})\nprint("Words", text.words())\n',env,async server=>{
  const replies=[await server.get('/credits'),await server.post('/credits/redeem',{code:'CR-0000-0000-0000-0000'}),await server.post('/credits/mint',{credits:5},as(admin)),
    await server.post('/credits/grant',{account:'a',credits:5},as(admin)),await server.post('/run',{input:'a b'}),await server.post('/run',{input:'a b'},as(admin))]
  for(const reply of replies){
    assert.equal(reply.status,501)
    assert.match(await message(reply),/Add auth\(\) from "auth-system-tavi"/)
  }
  assert.equal((await server.get('/health')).status,200)
  // A path that would shadow the program's own routes stops the feature at start with a sentence.
  const load=path=>spawnSync(process.execPath,['--input-type=module','-e','await (await import("./features/redeem-credits-tavi.mjs")).default({options:{path:process.argv[1]}},{},{},{})',path],{cwd:server.api,encoding:'utf8'})
  for(const path of ['/run','/run/credits','/health','credits','/credits/']){
    const tried=load(path)
    assert.notEqual(tried.status,0,path)
    assert.match(tried.stderr,/Use a path such as "\/credits"/,path)
  }
  assert.equal(load('/wallet').status,0)
})

console.log('PASS • credits: first-seen grant, mint, redeem and its refusals, paid runs, 402 when out, owner grant, concurrent runs, a late run, restart, 501 without auth')
