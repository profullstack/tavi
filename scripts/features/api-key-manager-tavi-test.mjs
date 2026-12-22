// api-key-manager-tavi: keys made, listed, used, limited and revoked through the generated server.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {withServer} from './_harness.mjs'
import {compile} from '../../src/compiler.mjs'

const program=(statement,accounts=true)=>'import { apiKeys } from "api-key-manager-tavi"\n'+(accounts?'import { auth } from "auth-system-tavi"\n':'')+
  'const text = await readText()\n'+(accounts?'auth()\n':'')+statement+'\nprint("Words", text.words())\n'
assert.deepEqual(compile(program('apiKeys({protect: true, limit: 3})',false)).features,[{name:'api-key-manager-tavi',options:{protect:true,limit:3},items:{}}])
assert.equal(compile('import { apiKeys } from "@profullstack/api-key-manager"\napiKeys()\nprint("A", 1)').features[0].name,'api-key-manager-tavi')
assert.throws(()=>compile(program('apiKeys({limit: 0})',false)),/positive number for limit/)
assert.throws(()=>compile(program('apiKeys({color: 1})',false)),/Unknown apiKeys setting color/)
assert.throws(()=>compile(program('apiKeys({}, {a: 1})',false)),/one argument/)

const admin=randomBytes(24).toString('hex')
const env={TAVI_ADMIN_TOKEN:admin,AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''}
const as=token=>token?{authorization:'Bearer '+token}:{}
const sleep=ms=>new Promise(done=>setTimeout(done,ms))

await withServer(program('apiKeys({protect: true, limit: 3})'),env,async server=>{
  const remove=(id,token)=>fetch(server.url+'/api-keys/'+id,{method:'DELETE',headers:as(token)})
  const list=async token=>(await (await server.get('/api-keys',as(token))).json()).keys
  const run=headers=>server.post('/run',{input:'one two three'},headers)
  // Nobody but the owner or a signed-in account reaches the keys.
  for(const token of [null,admin+'x','api_'+'0'.repeat(64)]){
    assert.equal((await server.get('/api-keys',as(token))).status,401)
    assert.equal((await server.post('/api-keys',{name:'x'},as(token))).status,401)
    assert.equal((await remove('some-id',token)).status,401)
  }
  // What a key needs.
  for(const body of [{},{name:'  '},{name:'x'.repeat(81)},{name:'a',permissions:['read']},{name:'a',permissions:'all'},{name:'a',expiresAt:'2001-01-01T00:00:00Z'},{name:'a',expiresAt:'soon'},{name:'a',expiresAt:99999999999999},['a']])
    assert.equal((await server.post('/api-keys',body,as(admin))).status,400,JSON.stringify(body))
  assert.equal((await fetch(server.url+'/api-keys',{method:'POST',headers:{'content-type':'application/json',...as(admin)},body:'{'})).status,400)
  assert.equal((await fetch(server.url+'/api-keys',{method:'PUT',headers:as(admin)})).status,405)
  assert.equal((await server.get('/api-keys/some-id',as(admin))).status,405)
  assert.equal((await server.get('/api-keys/a/b',as(admin))).status,404)
  assert.deepEqual(await list(admin),[])
  // The owner makes a key. The answer carries it once and the list never does.
  const made=await server.post('/api-keys',{name:' Build server ',permissions:{read:true}},as(admin))
  assert.equal(made.status,201)
  const first=await made.json()
  assert.match(first.key,/^api_[0-9a-f]{64}$/)
  assert.deepEqual({name:first.name,owner:first.owner,permissions:first.permissions,isActive:first.isActive,expiresAt:first.expiresAt,lastUsedAt:first.lastUsedAt},
    {name:'Build server',owner:'owner',permissions:{read:true},isActive:true,expiresAt:null,lastUsedAt:null})
  const listed=await server.get('/api-keys',as(admin)),listing=await listed.text()
  assert.ok(!listing.includes(first.key)&&!listing.includes(createHash('sha256').update(first.key).digest('hex')))
  assert.deepEqual(JSON.parse(listing).keys.map(k=>[k.id,k.name,k.key]),[[first.id,'Build server',undefined]])
  // On disk there is a SHA-256 hash and no key.
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(join(server.data,'api-keys.sqlite'),{readOnly:true})
  const row=db.prepare('SELECT key_hash, data FROM api_keys').get()
  db.close()
  assert.equal(row.key_hash,createHash('sha256').update(first.key).digest('hex'))
  assert.ok(!row.data.includes(first.key))
  // Accounts manage their own keys and see nobody else's.
  const signIn=async email=>{
    assert.equal((await server.post('/auth/register',{email,password:'Correct-Horse-9'})).status,201)
    return (await (await server.post('/auth/login',{email,password:'Correct-Horse-9'})).json()).tokens.accessToken
  }
  const ada=await signIn('ada@example.com'),bob=await signIn('bob@example.com')
  const adaKey=await (await server.post('/api-keys',{name:'Ada laptop'},as(ada))).json()
  const bobKey=await (await server.post('/api-keys',{name:'Bob laptop'},as(bob))).json()
  assert.match(adaKey.owner,/^account:/)
  assert.deepEqual((await list(ada)).map(k=>k.id),[adaKey.id])
  assert.deepEqual((await list(bob)).map(k=>k.id),[bobKey.id])
  assert.deepEqual((await list(admin)).map(k=>k.id).sort(),[first.id,adaKey.id,bobKey.id].sort())
  assert.equal((await remove(adaKey.id,bob)).status,404)
  assert.equal((await remove(first.id,bob)).status,404)
  assert.equal((await list(admin)).length,3)
  // The program runs for a caller with a key, in either header, and for nobody else.
  const none=await run({})
  assert.equal(none.status,401)
  assert.match((await none.json()).error.message,/X-API-Key header or as Authorization: Bearer/)
  assert.equal((await run({'x-api-key':'api_'+'0'.repeat(64)})).status,401)
  assert.equal((await run(as(admin))).status,401)
  assert.equal((await run(as(ada))).status,401)
  const ran=await run({'x-api-key':adaKey.key}),text=await ran.text()
  assert.equal(ran.status,200)
  assert.deepEqual(JSON.parse(text).outputs,[{label:'Words',value:3}])
  assert.deepEqual(JSON.parse(text).apiKey,{id:adaKey.id,name:'Ada laptop'})
  assert.ok(!text.includes(adaKey.key))
  assert.equal((await run(as(first.key))).status,200)
  assert.ok((await list(ada))[0].lastUsedAt)
  // Three requests a minute for each key: the fourth is refused, and another key is not affected.
  assert.equal((await run({'x-api-key':adaKey.key})).status,200)
  assert.equal((await run({'x-api-key':adaKey.key})).status,200)
  const over=await run({'x-api-key':adaKey.key})
  assert.equal(over.status,429)
  assert.equal(over.headers.get('retry-after'),'60')
  assert.equal((await run({'x-api-key':bobKey.key})).status,200)
  // A key stops working when it expires.
  const brief=await (await server.post('/api-keys',{name:'Brief',expiresAt:new Date(Date.now()+1500).toISOString()},as(admin))).json()
  assert.equal((await run({'x-api-key':brief.key})).status,200)
  await sleep(1600)
  assert.equal((await run({'x-api-key':brief.key})).status,401)
  // Keys and their counts are on disk: a restart keeps both.
  await server.restart()
  assert.equal((await list(admin)).length,4)
  assert.equal((await run(as(first.key))).status,200)
  assert.equal((await run({'x-api-key':adaKey.key})).status,429)
  // Revoking: an account its own key, the owner any key. A revoked key is refused.
  assert.equal((await remove(adaKey.id,ada)).status,200)
  assert.equal((await run({'x-api-key':adaKey.key})).status,401)
  assert.equal((await remove(adaKey.id,ada)).status,404)
  assert.deepEqual(await (await remove(bobKey.id,admin)).json(),{revoked:true,id:bobKey.id})
  assert.equal((await run({'x-api-key':bobKey.key})).status,401)
  assert.equal((await remove('no-such-key',admin)).status,404)
  // An account holds up to 20 keys.
  for(let n=0;n<20;n++)assert.equal((await server.post('/api-keys',{name:'Key '+n},as(bob))).status,201)
  assert.equal((await server.post('/api-keys',{name:'One more'},as(bob))).status,409)
  assert.equal((await list(bob)).length,20)
  // A path the server cannot use stops the start with a sentence that names the setting.
  const file=join(server.api,'app.json'),written=readFileSync(file,'utf8')
  for(const path of ['api-keys','/run','/Keys/']){
    const config=JSON.parse(written)
    config.features.find(f=>f.name==='api-key-manager-tavi').options.path=path
    writeFileSync(file,JSON.stringify(config))
    const failed=spawnSync(process.execPath,['server.mjs'],{cwd:server.api,env:{...process.env,PORT:'0',...env},encoding:'utf8',timeout:20000})
    writeFileSync(file,written)
    assert.notEqual(failed.status,0)
    assert.match(failed.stderr,/path setting of apiKeys/)
  }
})

// Without protect the program is open. Without the auth feature and without TAVI_ADMIN_TOKEN nobody manages keys.
// The path setting moves the routes, and without a data directory keys live in memory.
await withServer(program('apiKeys({path: "/tokens"})',false),{TAVI_ADMIN_TOKEN:'',TAVI_DATA_DIR:''},async server=>{
  assert.equal((await server.post('/run',{input:'one two'})).status,200)
  assert.equal((await server.get('/tokens',as(admin))).status,401)
  assert.equal((await server.get('/api-keys',as(admin))).status,404)
})
await withServer(program('apiKeys({path: "/tokens"})',false),{TAVI_ADMIN_TOKEN:admin,TAVI_DATA_DIR:''},async server=>{
  const made=await (await server.post('/tokens',{name:'Memory'},as(admin))).json()
  assert.deepEqual((await (await server.get('/tokens',as(admin))).json()).keys.map(k=>k.id),[made.id])
  const open=await (await server.post('/run',{input:'one two'},{'x-api-key':made.key})).json()
  assert.equal(open.apiKey,undefined)
  await server.restart()
  assert.deepEqual((await (await server.get('/tokens',as(admin))).json()).keys,[])
})
console.log('PASS • api-key-manager-tavi: owner and account keys made, listed without secrets and revoked, hashed on disk, protected runs in two headers, per-key limit, expiry, restart, account cap, start refused on a bad path')
