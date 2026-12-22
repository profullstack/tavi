// keys-tavi: real Power Keys minted with the package, checked by the generated server.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {withServer} from './_harness.mjs'
import {compile} from '../../src/compiler.mjs'
import {HEADER,generateKeypair,mintKey} from '../../src/vendor/keys/src/index.js'

const program=statement=>'import { keys } from "keys-tavi"\nconst text = await readText()\n'+statement+'\nprint("Words", text.words())\n'
assert.deepEqual(compile(program('keys({protect: true, scope: "tavi"})')).features,[{name:'keys-tavi',options:{protect:true,scope:'tavi'},items:{}}])
assert.equal(compile('import { keys } from "@profullstack/keys"\nkeys()\nprint("A", 1)').features[0].name,'keys-tavi')
assert.throws(()=>compile(program('keys({protect: "yes"})')),/Use a boolean for protect/)
assert.throws(()=>compile(program('keys({color: 1})')),/Unknown keys setting color/)
assert.throws(()=>compile(program('keys({}, {a: 1})')),/one argument/)

const now=Math.floor(Date.now()/1000)
const ours=await generateKeypair(),named=await generateKeypair(),stranger=await generateKeypair()
const mint=async(pair,claims)=>(await mintKey({privateKey:pair.privateKey,now,...claims})).key
const good=await mint(ours,{sub:'order-1',plan:'pro',scope:'tavi docs',exp:now+3600})
const every=await mint(named,{sub:'order-2',kid:'house-2',scope:'*'})
const elsewhere=await mint(ours,{sub:'order-3',scope:'docs'})
const expired=await mint(ours,{sub:'order-4',scope:'tavi',now:now-1000,exp:now-500})
const revoked=await mint(ours,{sub:'order-5',scope:'tavi'})
const unknown=await mint(stranger,{sub:'order-6',scope:'tavi'})
const dot=good.indexOf('.')
const forged=good.slice(0,dot+10)+(good[dot+10]==='A'?'B':'A')+good.slice(dot+11)
const env={KEYS_PUBLIC_KEYS:ours.publicKey+', house-2='+named.publicKey,KEYS_REVOKED:'order-5, order-9'}

await withServer(program('keys({protect: true, scope: "tavi"})'),env,async server=>{
  const run=headers=>server.post('/run',{input:'one two three'},headers)
  const verify=async headers=>{
    const reply=await server.get('/keys/verify',headers)
    assert.equal(reply.status,200)
    return reply.json()
  }
  // No key: refused, and the sentence says where a key goes.
  const none=await run({})
  assert.equal(none.status,401)
  assert.match((await none.json()).error.message,/X-Power-Key header or as Authorization: Bearer/)
  // A valid key is accepted in each place the package reads one, and the answer names its claims only.
  for(const headers of [{[HEADER]:good},{authorization:'Bearer '+good},{'x-api-key':good}]){
    const reply=await run(headers)
    assert.equal(reply.status,200)
    const text=await reply.text(),result=JSON.parse(text)
    assert.deepEqual(result.outputs,[{label:'Words',value:3}])
    assert.deepEqual(result.key,{sub:'order-1',plan:'pro'})
    assert.ok(!text.includes(good)&&!text.includes('pfs_'))
  }
  // A key with its own key id and the scope "*" passes the scope setting.
  assert.deepEqual((await (await run({[HEADER]:every})).json()).key,{sub:'order-2',plan:'lifetime'})
  for(const [token,status,message] of [[elsewhere,403,/does not cover tavi/],[expired,401,/has expired/],[revoked,403,/has been revoked/],[unknown,401,/is not valid/],[forged,401,/is not valid/]]){
    const reply=await run({[HEADER]:token})
    assert.equal(reply.status,status)
    const text=await reply.text()
    assert.match(JSON.parse(text).error.message,message)
    assert.ok(!text.includes(token))
  }
  // Text that is not shaped like a key counts as no key.
  assert.equal((await run({[HEADER]:'hello'})).status,401)
  // GET /keys/verify reports the same judgement and the claims.
  assert.deepEqual(await verify({[HEADER]:good}),{valid:true,key:{sub:'order-1',plan:'pro',scope:'tavi docs',kid:ours.kid,iat:now,exp:now+3600}})
  assert.deepEqual((await verify({authorization:'Bearer '+every})).key,{sub:'order-2',plan:'lifetime',scope:'*',kid:'house-2',iat:now,exp:null})
  for(const [headers,reason] of [[{},'missing'],[{[HEADER]:elsewhere},'wrong scope'],[{[HEADER]:expired},'expired'],[{[HEADER]:revoked},'revoked'],[{[HEADER]:unknown},'unknown signer'],[{[HEADER]:forged},'bad signature']])
    assert.deepEqual(await verify(headers),{valid:false,reason})
  assert.equal((await server.post('/keys/verify',{})).status,405)
  assert.equal((await server.get('/health')).status,200)
  // A malformed variable stops the start with a sentence that names it.
  const start=extra=>spawnSync(process.execPath,['server.mjs'],{cwd:server.api,env:{...process.env,PORT:'0',...env,...extra},encoding:'utf8',timeout:20000})
  for(const value of ['not-a-public-key','house-2='+named.publicKey+','+'house-2='+ours.publicKey,'jLvYMNng='+ours.publicKey]){
    const failed=start({KEYS_PUBLIC_KEYS:value})
    assert.notEqual(failed.status,0)
    assert.match(failed.stderr,/KEYS_PUBLIC_KEYS/)
  }
  // So does a scope the compiler cannot check: it has to be one name.
  const file=join(server.api,'app.json'),written=readFileSync(file,'utf8'),config=JSON.parse(written)
  config.features[0].options.scope='two names'
  writeFileSync(file,JSON.stringify(config))
  const failed=start({})
  writeFileSync(file,written)
  assert.notEqual(failed.status,0)
  assert.match(failed.stderr,/scope setting of keys/)
})

// Without protect the program is open, and a valid key is still named in the answer.
// Without KEYS_PUBLIC_KEYS only the signers that ship in the package are trusted.
await withServer(program('keys()'),{KEYS_PUBLIC_KEYS:'',KEYS_REVOKED:''},async server=>{
  const open=await server.post('/run',{input:'one two'})
  assert.equal(open.status,200)
  assert.equal((await open.json()).key,undefined)
  const ignored=await server.post('/run',{input:'one two'},{[HEADER]:good})
  assert.equal(ignored.status,200)
  assert.equal((await ignored.json()).key,undefined)
  assert.deepEqual(await (await server.get('/keys/verify',{[HEADER]:good})).json(),{valid:false,reason:'unknown signer'})
})
await withServer(program('keys()'),env,async server=>{
  assert.deepEqual((await (await server.post('/run',{input:'one two'},{[HEADER]:elsewhere})).json()).key,{sub:'order-3',plan:'lifetime'})
  assert.equal((await (await server.post('/run',{input:'one two'},{[HEADER]:revoked})).json()).key,undefined)
})
console.log('PASS • keys-tavi: minted Power Keys accepted in three headers, missing, expired, revoked, forged, unknown signer and wrong scope refused, /keys/verify, open mode, start refused on a bad KEYS_PUBLIC_KEYS or scope')
