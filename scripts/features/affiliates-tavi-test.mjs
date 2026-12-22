// The affiliates feature on the real generated server: codes, links, the invite allowance, single use,
// first touch, both sides of who invited whom, quotes, the owner routes, missing auth and a restart.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import {withServer} from './_harness.mjs'
import {compile} from '../../src/compiler.mjs'
import {modules} from '../../src/modules.mjs'

const head='import { auth } from "auth-system-tavi"\nimport { affiliates } from "affiliates-tavi"\n'
const program=head+'auth()\naffiliates({invites: 2, levels: 3})\nprint("Words", 1)\n'
assert.deepEqual(compile(program).features,[{name:'auth-system-tavi',options:{},items:[]},{name:'affiliates-tavi',options:{invites:2,levels:3},items:{}}])
for(const [source,message] of [['affiliates({invites: 0})',/positive number for invites/],['affiliates({invites: "3"})',/Use a number for invites/],
  ['affiliates({color: 1})',/Unknown affiliates setting color/],['affiliates({}, {a: 1})',/one argument/],['affiliates()\naffiliates()',/Only one affiliates/]])
  assert.throws(()=>compile(head+'auth()\n'+source+'\nprint("A", 1)'),message)
// The bundled example compiles, switches both features on and prints what package.json expects.
const bundled=modules.find(m=>m.name==='affiliates-tavi')
assert.deepEqual(compile(bundled.example).features.map(f=>f.name),['affiliates-tavi','auth-system-tavi'])
assert.deepEqual(bundled.expected,[600,200,800])

const admin='owner-token-for-the-affiliates-test'
const env={TAVI_ADMIN_TOKEN:admin,TAVI_PUBLIC_URL:'https://club.example',AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''}
const as=token=>({authorization:'Bearer '+token})
const message=async reply=>(await reply.json()).error.message

await withServer(program,env,async server=>{
  // Both packages are copied in, and no bare package import is left: the target runs with no npm install.
  assert.deepEqual(readdirSync(join(server.api,'vendor')).sort(),['.keep','affiliates','auth-system','bcryptjs','jsonwebtoken','referrals','uuid'])
  for(const file of readdirSync(join(server.api,'vendor/affiliates/src')))
    assert.ok(!/from\s*['"]@profullstack\//.test(readFileSync(join(server.api,'vendor/affiliates/src',file),'utf8')),file)
  assert.match(readFileSync(join(server.api,'vendor/affiliates/src/affiliates.js'),'utf8'),/from '\.\.\/\.\.\/referrals\/src\/index\.js'/)

  const people={}
  for(const name of ['ada','ben','cy']){
    const made=await server.post('/auth/register',{email:name+'@example.com',password:'Correct-Horse-9',name})
    assert.equal(made.status,201)
    const account=await made.json()
    people[name]={id:account.user.id,token:account.tokens.accessToken}
  }
  const {ada,ben,cy}=people
  const mine=async who=>(await server.get('/affiliates',as(who.token))).json()

  // Every account route needs a sign-in. The quote does not.
  for(const [method,path] of [['get','/affiliates'],['get','/affiliates/invites'],['post','/affiliates/invites'],['post','/affiliates/claim']]){
    const reply=method==='get'?await server.get(path):await server.post(path,{})
    assert.equal(reply.status,401,path)
  }
  assert.equal((await server.get('/affiliates',as(ada.token+'x'))).status,401)
  assert.equal((await server.get('/affiliates/nothing',as(ada.token))).status,404)

  // A code and a share link per account. The code is stable, and nobody is referred yet.
  const first=await mine(ada)
  assert.match(first.code,/^[0-9A-HJKMNP-TV-Z]{8}$/)
  assert.equal(first.link,'https://club.example/?ref='+first.code)
  assert.deepEqual(first.invites,{total:2,used:0,left:2})
  assert.deepEqual(first.invited,[])
  assert.equal(first.referredBy,null)
  assert.deepEqual(first.split,{affiliate:0.6,customer:0.2})
  assert.deepEqual(first.levels,[0.6,0.1,0.05])
  assert.equal((await mine(ada)).code,first.code)
  const benCode=(await mine(ben)).code,cyCode=(await mine(cy)).code
  assert.equal(new Set([first.code,benCode,cyCode]).size,3)

  // The invite allowance: two codes, then a refusal.
  const invite=async(who,body={})=>server.post('/affiliates/invites',body,as(who.token))
  const one=await invite(ada,{note:'for ben'})
  assert.equal(one.status,201)
  const inviteOne=await one.json()
  assert.match(inviteOne.code,/^INV-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/)
  assert.equal(inviteOne.left,1)
  assert.equal(inviteOne.note,'for ben')
  assert.ok(inviteOne.expiresAt>Date.now())
  // A POST with no body at all is accepted too.
  const two=await fetch(server.url+'/affiliates/invites',{method:'POST',headers:as(ada.token)})
  assert.equal(two.status,201)
  const inviteTwo=await two.json()
  assert.equal(inviteTwo.left,0)
  const over=await invite(ada)
  assert.equal(over.status,403)
  assert.match(await message(over),/no invites left.*may create 2/)
  assert.equal((await fetch(server.url+'/affiliates/invites',{method:'POST',headers:{...as(ada.token),'content-type':'application/json'},body:'{nope'})).status,400)
  const listed=await (await server.get('/affiliates/invites',as(ada.token))).json()
  assert.deepEqual([listed.total,listed.used,listed.left,listed.invites.length],[2,2,0,2])
  assert.ok(listed.invites.every(i=>i.used===false&&i.usedBy===null&&i.code===undefined))
  // Only a hash of an invite code is stored.
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(join(server.data,'affiliates.sqlite'),{readOnly:true})
  const stored=JSON.stringify(db.prepare('SELECT * FROM aff_invites').all())
  db.close()
  assert.ok(!stored.includes(inviteOne.code)&&!stored.includes(inviteOne.code.replaceAll('-','')))

  // Quotes: the package's split for a known affiliate code and a known invite code, 404 for an unknown one.
  const quoted=await server.get('/affiliates/quote?amount=10000&code='+first.code.toLowerCase())
  assert.equal(quoted.status,200)
  assert.deepEqual(await quoted.json(),{kind:'affiliate',amountCents:10000,discountCents:2000,finalAmountCents:8000,commissionCents:6000,
    levels:[{level:1,rate:0.6,cents:6000},{level:2,rate:0.1,cents:1000},{level:3,rate:0.05,cents:500}]})
  assert.equal((await (await server.get('/affiliates/quote?amount=999&code='+inviteOne.code)).json()).kind,'invite')
  assert.deepEqual(await (async()=>{const q=await (await server.get('/affiliates/quote?amount=999&code='+first.code)).json();return [q.discountCents,q.commissionCents,q.finalAmountCents]})(),[199,599,800])
  assert.equal((await server.get('/affiliates/quote?amount=10000&code=ZZZZZZZZ')).status,404)
  assert.equal((await server.get('/affiliates/quote?amount=10000&code=INV-0000-0000-0000')).status,404)
  for(const query of ['code='+first.code,'amount=0&code='+first.code,'amount=1.5&code='+first.code,'amount=-5&code='+first.code,'amount=1000'])
    assert.equal((await server.get('/affiliates/quote?'+query)).status,400,query)

  // Claims. No self-claim, with either kind of code.
  const claim=(who,code)=>server.post('/affiliates/claim',code===undefined?{}:{code},as(who.token))
  for(const code of [first.code,inviteOne.code]){
    const self=await claim(ada,code)
    assert.equal(self.status,400)
    assert.match(await message(self),/your own code/)
  }
  assert.equal((await claim(ben)).status,400)
  assert.equal((await claim(ben,42)).status,400)
  assert.equal((await claim(ben,'ZZZZZZZZ')).status,404)
  assert.equal((await claim(ben,'INV-0000-0000-0000')).status,404)
  // Ben comes through Ada's invite code, typed in lower case without dashes.
  const benClaim=await claim(ben,inviteOne.code.toLowerCase().replaceAll('-',''))
  assert.equal(benClaim.status,200)
  assert.deepEqual(await benClaim.json(),{claimed:'invite',referredBy:{account:ada.id,via:'invite'}})
  // First touch only: Ben cannot claim again, by invite or by affiliate code, and the unused invite stays unused.
  for(const code of [inviteTwo.code,cyCode,first.code]){
    const again=await claim(ben,code)
    assert.equal(again.status,409)
    assert.match(await message(again),/Only the first one counts/)
  }
  // Single use: Cy cannot spend the invite Ben used, and a quote for it says it is gone.
  const spent=await claim(cy,inviteOne.code)
  assert.equal(spent.status,409)
  assert.match(await message(spent),/already been used/)
  assert.equal((await server.get('/affiliates/quote?amount=1000&code='+inviteOne.code)).status,410)
  // Cy comes through Ben's affiliate code, sent as ?ref= with no body field.
  const cyClaim=await fetch(server.url+'/affiliates/claim?ref='+benCode,{method:'POST',headers:as(cy.token)})
  assert.equal(cyClaim.status,200)
  assert.deepEqual(await cyClaim.json(),{claimed:'link',referredBy:{account:ben.id,via:'link'}})
  assert.equal((await claim(cy,first.code)).status,409)
  // Ada is above Ben and Cy, so their codes would make a loop.
  const loop=await claim(ada,cyCode)
  assert.equal(loop.status,409)
  assert.match(await message(loop),/an account you referred/)

  // Who invited whom, from both sides.
  const check=async()=>{
    const [a,b,c]=[await mine(ada),await mine(ben),await mine(cy)]
    assert.deepEqual(a.invited.map(m=>[m.account,m.via]),[[ben.id,'invite']])
    assert.equal(a.referredBy,null)
    assert.deepEqual(a.invites,{total:2,used:2,left:0})
    assert.deepEqual(b.referredBy,{account:ada.id,via:'invite'})
    assert.deepEqual(b.invited.map(m=>[m.account,m.via]),[[cy.id,'link']])
    assert.deepEqual(c.referredBy,{account:ben.id,via:'link'})
    assert.deepEqual(c.invited,[])
    assert.equal(a.code,first.code)
    const codes=(await (await server.get('/affiliates/invites',as(ada.token))).json()).invites
    assert.deepEqual(codes.map(i=>[i.id,i.used,i.usedBy]).sort(),[[inviteOne.id,true,ben.id],[inviteTwo.id,false,null]].sort())
  }
  await check()

  // Owner routes: 403 without the admin token, with an account's token and with a wrong token.
  for(const headers of [{},as(ada.token),as(admin+'x')]){
    const all=await server.get('/affiliates/all',headers)
    assert.equal(all.status,403)
    assert.ok(!(await all.text()).includes(admin))
    assert.equal((await server.post('/affiliates/payouts',{account:cy.id,amount:10000},headers)).status,403)
  }
  const all=await (await server.get('/affiliates/all',as(admin))).json()
  assert.equal(all.count,2)
  assert.deepEqual(all.attributions.map(r=>[r.account,r.referredBy,r.via,r.code]),[[ben.id,ada.id,'invite',undefined],[cy.id,ben.id,'link',benCode]])
  // A sale by Cy pays Ben at level 1 and Ada at level 2. Nothing is recorded.
  const paid=await server.post('/affiliates/payouts',{account:cy.id,amount:10000},as(admin))
  assert.equal(paid.status,200)
  assert.deepEqual(await paid.json(),{account:cy.id,recorded:false,amountCents:10000,discountCents:2000,
    lines:[{affiliateId:ben.id,level:1,rate:0.6,cents:6000},{affiliateId:ada.id,level:2,rate:0.1,cents:1000}],totalCents:7000})
  assert.deepEqual((await (await server.post('/affiliates/payouts',{account:ada.id,amount:10000},as(admin))).json()).lines,[])
  assert.equal((await server.post('/affiliates/payouts',{account:cy.id,amount:'10000'},as(admin))).status,400)
  assert.equal((await server.post('/affiliates/payouts',{amount:10000},as(admin))).status,400)
  // The package does not track sales, so there is no sales route.
  assert.equal((await server.post('/affiliates/sales',{account:cy.id,amount:10000},as(admin))).status,404)

  // Everything is on disk: a restart keeps codes, invites and attributions.
  await server.restart()
  await check()
  assert.equal((await (await server.get('/affiliates/all',as(admin))).json()).count,2)
  assert.equal((await claim(cy,inviteTwo.code)).status,409)
  assert.equal((await invite(ada)).status,403)
  assert.equal((await invite(ben)).status,201)

  // Settings the compiler cannot judge stop the start with a sentence that names the setting.
  const startWith=async(change,extra={})=>{
    const file=join(server.api,'app.json'),saved=readFileSync(file,'utf8'),config=JSON.parse(saved)
    Object.assign(config.features.find(f=>f.name==='affiliates-tavi').options,change)
    writeFileSync(file,JSON.stringify(config))
    const child=spawn(process.execPath,['server.mjs'],{cwd:server.api,env:{...process.env,PORT:'0',TAVI_DATA_DIR:server.data,...env,...extra},stdio:['ignore','pipe','pipe']})
    let output=''
    child.stdout.on('data',d=>output+=d)
    child.stderr.on('data',d=>output+=d)
    const timer=setTimeout(()=>child.kill(),10000)
    const [code]=await once(child,'exit')
    clearTimeout(timer)
    writeFileSync(file,saved)
    return {code,output}
  }
  for(const [change,extra,expected] of [[{invites:2.5},{},/invites must be a whole number/],[{levels:11},{},/levels must be a whole number from 1 to 10/],
    [{levels:1.5},{},/levels must be a whole number/],[{path:'/a//b'},{},/path such as/],[{},{TAVI_PUBLIC_URL:'club'},/TAVI_PUBLIC_URL must be a full address/]]){
    const failed=await startWith(change,extra)
    assert.ok(failed.code!==0&&failed.code!==null,JSON.stringify(change))
    assert.match(failed.output,expected)
    assert.ok(!failed.output.includes(admin))
  }
})

// Without TAVI_PUBLIC_URL there is no link, without TAVI_ADMIN_TOKEN the owner routes are closed, and the default allowance is 3.
await withServer(head+'affiliates({path: "/partners"})\nauth()\nprint("Words", 1)\n',{TAVI_ADMIN_TOKEN:'',TAVI_PUBLIC_URL:'',AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''},async server=>{
  const account=await (await server.post('/auth/register',{email:'dee@example.com',password:'Correct-Horse-9'})).json()
  const me=await (await server.get('/partners',as(account.tokens.accessToken))).json()
  assert.equal(me.link,null)
  assert.deepEqual(me.invites,{total:3,used:0,left:3})
  assert.deepEqual(me.levels,[0.6])
  assert.deepEqual((await (await server.get('/partners/quote?amount=1000&code='+me.code)).json()).levels,[{level:1,rate:0.6,cents:600}])
  assert.equal((await server.get('/partners/all',as(''))).status,403)
  assert.equal((await server.get('/partners/all',as(account.tokens.accessToken))).status,403)
  assert.equal((await server.get('/affiliates')).status,404)
})

// Without the auth feature every route answers 501 and says what to add.
await withServer('import { affiliates } from "affiliates-tavi"\naffiliates()\nprint("Words", 1)\n',{TAVI_ADMIN_TOKEN:admin},async server=>{
  for(const reply of [await server.get('/affiliates'),await server.get('/affiliates/invites'),await server.post('/affiliates/invites',{}),await server.post('/affiliates/claim',{code:'ZZZZZZZZ'}),
    await server.get('/affiliates/quote?amount=1000&code=ZZZZZZZZ'),await server.get('/affiliates/all',as(admin)),await server.post('/affiliates/payouts',{account:'a',amount:1},as(admin)),await server.get('/affiliates/nothing')]){
    assert.equal(reply.status,501)
    assert.match(await message(reply),/Add auth\(\) from "auth-system-tavi"/)
  }
  assert.equal((await server.get('/health')).status,200)
  assert.equal((await server.post('/run',{input:''})).status,200)
})
console.log('PASS • affiliates: codes and share links, invite allowance, single use, first touch, no self-claim or loop, both sides of who invited whom, quotes, owner routes and their 403, 501 without auth, start failures, restart')
