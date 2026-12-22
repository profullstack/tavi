// The vault feature against the real generated server: the client side is the package's own sealer
// and vault client, so the server only ever receives what a browser would send it.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {withServer} from './_harness.mjs'
import {compile} from '../../src/compiler.mjs'
import {modules} from '../../src/modules.mjs'
import {createSealer,bytesToBase64,isSealRecord,isCipherBlob} from '../../src/vendor/sealed-secrets/src/index.js'
import {createVaultClient} from '../../src/vendor/sealed-secrets/src/vault-ui.js'

const name='sealed-secrets-tavi'
const program=statement=>'import { auth } from "auth-system-tavi"\nimport { vault } from "sealed-secrets-tavi"\nconst text = await readText()\nauth()\n'+statement+'\nprint("Words", text.words())\n'

// The statement compiles to plain data for the API target, under the bundled name or the npm name.
assert.deepEqual(compile(program('vault({path: "/vault", title: "Team keys"})')).features.at(-1),{name,options:{path:'/vault',title:'Team keys'},items:{}})
assert.equal(compile('import { vault } from "@profullstack/sealed-secrets"\nvault()\nprint("A", 1)').features[0].name,name)
for(const [statement,message] of [['vault({color: "red"})',/Unknown vault setting color/],['vault({path: 5})',/Use a string for path/],['vault({}, {a: 1})',/one argument/],['vault()\nvault()',/Only one vault/]])
  assert.throws(()=>compile(program(statement)),message)
const module=modules.find(m=>m.name===name)
assert.deepEqual(compile(module.example).features.map(f=>f.name),['auth-system-tavi',name])
assert.equal(module.upstream['@profullstack/sealed-secrets'],JSON.parse(readFileSync('src/vendor/sealed-secrets/package.json','utf8')).version)
for(const file of ['LICENSE','src/index.js','src/seal.js','src/vault-server.js','src/vault-card.js','src/vault-ui.js','src/vault-ui-auto.js'])assert.ok(existsSync('src/vendor/sealed-secrets/'+file),file)

// Values that must never reach the server or its disk.
const passphrase='correct horse battery staple 41',changed='a second passphrase for ada 77',bobPassphrase='bob keeps his own counsel 12'
const plaintext='ghp_PLAINTEXT_TOKEN_0f3a9c5e7b21',leak='LEAK-MARKER-6c1d'

await withServer(program('vault({title: "Team keys"})'),{AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:'',VAULT_APP:''},async server=>{
  assert.deepEqual(readdirSync(join(server.api,'vendor')).sort(),['.keep','auth-system','bcryptjs','jsonwebtoken','sealed-secrets','uuid'])
  const send=(method,path,body,token)=>fetch(server.url+path,{method,headers:{...(body===undefined?{}:{'content-type':'application/json'}),...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)})
  const read=async reply=>({status:reply.status,...(await reply.json())})
  const account=async email=>{
    const made=await (await send('POST','/auth/register',{email,password:'Correct-Horse-9'})).json()
    return {id:made.user.id,token:made.tokens.accessToken}
  }
  const ada=await account('ada@example.com'),bob=await account('bob@example.com'),cy=await account('cy@example.com')

  // Signed out, or with a token that is not one, every vault route answers 401 in the package's error shape.
  const closed=[['GET','/vault'],['POST','/vault',{}],['PUT','/vault',{}],['POST','/vault/unlock',{}],['POST','/vault/lock',{}],['GET','/vault/secrets'],['PUT','/vault/secrets',{}],['GET','/vault/card']]
  for(const [method,path,body] of closed)for(const token of [undefined,ada.token+'x']){
    const reply=await read(await send(method,path,body,token))
    assert.equal(reply.status,401,method+' '+path)
    assert.match(reply.error,/^Sign in first\./)
  }
  assert.equal((await send('GET','/vault/nothing',undefined,ada.token)).status,404)
  assert.equal((await send('DELETE','/vault',undefined,ada.token)).status,404)

  // A new account has no vault. The reply names the app, scope and user id the client must seal under.
  const empty=await read(await send('GET','/vault',undefined,ada.token))
  assert.deepEqual(empty,{status:200,app:'main',scope:'user_settings',userId:ada.id,exists:false,unlocked:false,expiresAt:null,seal:null})
  assert.deepEqual(await read(await send('GET','/vault/secrets',undefined,ada.token)),{status:200,secrets:null,revision:0,updatedAt:null})
  for(const [method,path,body] of [['POST','/vault/unlock',{dek:'AAAA'}],['PUT','/vault',{}],['PUT','/vault/secrets',{secrets:{ciphertext:'AAAA',iv:'AAAAAAAAAAAAAAAA',tag:'AAAAAAAAAAAAAAAAAAAAAA=='},revision:0}]]){
    const reply=await read(await send(method,path,body,ada.token))
    assert.deepEqual([reply.status,reply.code],[404,'vault_missing'],method+' '+path)
  }

  // Create: the client makes the seal from the passphrase and sends the sealed record only.
  const sealer=createSealer({app:empty.app,scope:empty.scope})
  const made=await sealer.createSeal(passphrase,ada.id)
  for(const body of [{},{seal:null},{seal:{v:2}},{seal:{...made.seal,wrapped_dek:{...made.seal.wrapped_dek,iv:'not base64 !'}}},[made.seal]])
    assert.equal((await send('POST','/vault',body,ada.token)).status,400)
  assert.equal((await fetch(server.url+'/vault',{method:'POST',headers:{authorization:'Bearer '+ada.token},body:'{not json'})).status,400)
  // A field the package does not define is dropped before the record is stored.
  assert.deepEqual(await read(await send('POST','/vault',{seal:{...made.seal,hint:leak},note:leak},ada.token)),{status:201,exists:true})
  assert.equal((await read(await send('POST','/vault',{seal:made.seal},ada.token))).status,409)
  const stored=await read(await send('GET','/vault',undefined,ada.token))
  assert.deepEqual(stored.seal,made.seal)
  assert.ok(isSealRecord(stored.seal)&&stored.exists&&!stored.unlocked)

  // Unlock sends the data key, never the passphrase. The server checks it and keeps only an expiry.
  const dek=bytesToBase64(made.dek)
  assert.equal((await send('POST','/vault/unlock',{dek:bytesToBase64(new Uint8Array(32))},ada.token)).status,403)
  for(const bad of [{},{dek:'%%%'},{dek:42},{dek:dek.slice(0,20)}])assert.equal((await send('POST','/vault/unlock',bad,ada.token)).status,403)
  assert.equal((await send('POST','/vault/unlock',{dek,ttl:'soon'},ada.token)).status,400)
  const unlocked=await read(await send('POST','/vault/unlock',{dek,ttl:'1h'},ada.token))
  assert.equal(unlocked.status,200)
  assert.ok(unlocked.unlocked&&Date.parse(unlocked.expiresAt)-Date.now()>3500e3&&Date.parse(unlocked.expiresAt)-Date.now()<=3600e3)
  assert.equal((await read(await send('GET','/vault',undefined,ada.token))).unlocked,true)

  // Seal a secret on the client, store the blob, read it back and open it with a key made from the passphrase.
  const sealed=await sealer.sealSecrets(made.dek,{GITHUB_TOKEN:plaintext},ada.id)
  assert.equal((await send('PUT','/vault/secrets',{secrets:{GITHUB_TOKEN:plaintext},revision:0},ada.token)).status,400)
  assert.equal((await send('PUT','/vault/secrets',{secrets:{...sealed,iv:'AAAA'},revision:0},ada.token)).status,400)
  assert.deepEqual([(await read(await send('PUT','/vault/secrets',{secrets:sealed,revision:3},ada.token))).code],['revision_conflict'])
  const saved=await read(await send('PUT','/vault/secrets',{secrets:{...sealed,extra:leak},revision:0},ada.token))
  assert.deepEqual([saved.status,saved.revision],[200,1])
  assert.equal((await send('PUT','/vault/secrets',{secrets:sealed,revision:0},ada.token)).status,409)
  const open=async(who,secret)=>{
    const {seal}=await read(await send('GET','/vault',undefined,who.token))
    const key=await sealer.unlockSeal(seal,secret,who.id)
    const {secrets,revision}=await read(await send('GET','/vault/secrets',undefined,who.token))
    return {key,seal,revision,secrets:secrets&&await sealer.unsealSecrets(key,secrets,who.id)}
  }
  const first=await open(ada,passphrase)
  assert.deepEqual(first.secrets,{GITHUB_TOKEN:plaintext})
  assert.equal(first.revision,1)
  // A wrong passphrase fails on the client. Nothing is sent to find that out.
  await assert.rejects(sealer.unlockSeal(first.seal,'correct horse battery staple 42',ada.id),{name:'WrongPassphraseError'})
  await assert.rejects(createSealer({app:'another-app'}).unlockSeal(first.seal,passphrase,ada.id),{name:'WrongPassphraseError'})

  // The recovery key opens the same data key.
  const recovered=await sealer.unlockSealWithRecovery(first.seal,made.recoveryKey,ada.id)
  assert.deepEqual(recovered,first.key)
  await assert.rejects(sealer.unlockSealWithRecovery(first.seal,made.recoveryKey.replace(/^./,c=>c==='A'?'B':'A'),ada.id),{name:'WrongPassphraseError'})

  // One account cannot read or replace another account's vault. A user id in the body or query is ignored.
  assert.deepEqual(await read(await send('GET','/vault?userId='+ada.id,undefined,bob.token)),{status:200,app:'main',scope:'user_settings',userId:bob.id,exists:false,unlocked:false,expiresAt:null,seal:null})
  assert.equal((await read(await send('GET','/vault/secrets?userId='+ada.id,undefined,bob.token))).secrets,null)
  assert.equal((await send('PUT','/vault',{seal:made.seal,dek,userId:ada.id},bob.token)).status,404)
  const bobs=await sealer.createSeal(bobPassphrase,bob.id)
  assert.equal((await send('POST','/vault',{seal:bobs.seal,userId:ada.id},bob.token)).status,201)
  assert.equal((await send('PUT','/vault',{seal:made.seal,dek,userId:ada.id},bob.token)).status,403)
  assert.equal((await send('PUT','/vault',{seal:made.seal,dek:bytesToBase64(bobs.dek)},bob.token)).status,403)
  assert.equal((await send('POST','/vault/unlock',{dek,userId:ada.id},bob.token)).status,403)
  assert.deepEqual((await read(await send('GET','/vault',undefined,bob.token))).seal,bobs.seal)
  assert.deepEqual((await read(await send('GET','/vault',undefined,ada.token))).seal,made.seal)
  assert.deepEqual((await open(ada,passphrase)).secrets,{GITHUB_TOKEN:plaintext})
  // Bob can store a copy of Ada's blob as his own, but his key does not open it and hers stays as it was.
  assert.equal((await send('PUT','/vault/secrets',{secrets:sealed,revision:0},bob.token)).status,200)
  await assert.rejects(sealer.unsealSecrets(bobs.dek,sealed,bob.id))
  await assert.rejects(sealer.unsealSecrets(made.dek,sealed,bob.id))

  // The package's own browser client drives the same routes: change the passphrase with the recovery key.
  const client=who=>createVaultClient({app:empty.app,scope:empty.scope,userId:who.id,endpoint:'/vault',
    fetch:(path,init)=>fetch(server.url+path,{...init,headers:{...init.headers,...(who.token?{authorization:'Bearer '+who.token}:{})}})})
  assert.deepEqual(await client(ada).changePassphrase({passphrase:made.recoveryKey,recovery:true,newPassphrase:changed}),{exists:true})
  await assert.rejects(open(ada,passphrase),{name:'WrongPassphraseError'})
  const second=await open(ada,changed)
  assert.deepEqual(second.secrets,{GITHUB_TOKEN:plaintext})
  assert.deepEqual(await sealer.unlockSealWithRecovery(second.seal,made.recoveryKey,ada.id),second.key)
  // Create, lock and unlock through that client for a third account, and its errors are sentences.
  const cys=await client(cy).create({passphrase:'cy has a long passphrase 5',confirm:'cy has a long passphrase 5',ttl:'8h'})
  assert.match(cys.recoveryKey,/^[A-Z0-9]{4}(-[A-Z0-9]{1,4}){12}$/)
  assert.equal(cys.unlock.unlocked,true)
  assert.equal((await client(cy).status()).unlocked,true)
  assert.deepEqual(await client(cy).lock(),{unlocked:false,expiresAt:null})
  assert.equal((await client(cy).status()).unlocked,false)
  await assert.rejects(client(cy).unlock({passphrase:'cy has a wrong passphrase 5'}),/That passphrase does not open your vault\./)
  assert.equal((await client(cy).unlock({passphrase:cys.recoveryKey,recovery:true,ttl:'1h'})).unlocked,true)
  await assert.rejects(client(cy).create({passphrase:'cy has a long passphrase 5'}),/You already have a key vault\./)
  await assert.rejects(client({id:cy.id}).status(),/^Error: Sign in first\./)

  // The demonstration page, its script and style, the card for the caller, and the package's browser files.
  const page=await send('GET','/vault/ui')
  assert.equal(page.status,200)
  assert.match(page.headers.get('content-type'),/^text\/html/)
  assert.match(page.headers.get('content-security-policy'),/script-src 'self'.*form-action 'none'/)
  const html=await page.text()
  assert.match(html,/^<!doctype html>/)
  assert.ok(html.includes('data-base="/vault"')&&html.includes('data-app="main"')&&html.includes('<title>Team keys</title>')&&html.includes('src="ui.js"'))
  assert.ok(!/https?:\/\//.test(html),'The page loads nothing from another host')
  for(const [path,type] of [['/vault/ui.js','text/javascript'],['/vault/ui.css','text/css']]){
    const reply=await send('GET',path)
    assert.equal(reply.status,200,path)
    assert.ok(reply.headers.get('content-type').startsWith(type),path)
    assert.ok(!/https?:\/\//.test(await reply.text()),path)
  }
  for(const file of ['seal.js','vault-ui.js','vault-ui-auto.js']){
    const reply=await send('GET','/vault/assets/'+file)
    assert.equal(reply.status,200,file)
    assert.match(reply.headers.get('content-type'),/^text\/javascript/)
    assert.equal(reply.headers.get('x-content-type-options'),'nosniff')
    assert.ok(Buffer.from(await reply.arrayBuffer()).equals(readFileSync('src/vendor/sealed-secrets/src/'+file)),file)
  }
  // The files import each other by relative path, so a browser needs nothing but these routes.
  for(const file of ['seal.js','vault-ui.js','vault-ui-auto.js'])
    for(const [,from] of readFileSync('src/vendor/sealed-secrets/src/'+file,'utf8').matchAll(/^import .* from '([^']+)'/gm))assert.match(from,/^\.\/(seal|vault-ui)\.js$/)
  for(const path of ['/vault/assets/vault-server.js','/vault/assets/','/vault/assets/..%2f..%2fserver.mjs','/vault/assets/%2e%2e/%2e%2e/app.json','/vault/assets/seal.js/x'])
    assert.equal((await send('GET',path)).status,404,path)
  const card=await send('GET','/vault/card',undefined,ada.token)
  assert.match(card.headers.get('content-type'),/^text\/html/)
  const markup=await card.text()
  assert.ok(markup.includes('data-key-vault')&&markup.includes('data-user="'+ada.id+'"')&&markup.includes('data-endpoint="/vault"')&&markup.includes('data-app="main"')&&markup.includes('<h2>Team keys</h2>')&&markup.includes('data-vault-unlock'))
  assert.ok((await (await send('GET','/vault/card',undefined,(await account('dee@example.com')).token)).text()).includes('data-vault-create'))
  // The card shows the unlocked state only to a page that says it still holds the data key.
  assert.ok((await (await send('GET','/vault/card?held=1',undefined,cy.token)).text()).includes('data-vault-lock'))
  assert.ok((await (await send('GET','/vault/card',undefined,cy.token)).text()).includes('data-vault-unlock'))

  // What is on disk: sealed records only. No passphrase, recovery key, data key, secret or secret name.
  const disk=()=>Buffer.concat(readdirSync(server.data).map(file=>readFileSync(join(server.data,file))))
  const absent=bytes=>{
    for(const [label,value] of Object.entries({passphrase,changed,bobPassphrase,plaintext,leak,name:'GITHUB_TOKEN',recovery:made.recoveryKey,cyRecovery:cys.recoveryKey,dek,dek2:bytesToBase64(first.key),bobDek:bytesToBase64(bobs.dek)}))
      assert.ok(!bytes.includes(value)&&!bytes.includes(Buffer.from(value,'utf16le')),'The data directory holds the '+label)
  }
  assert.ok(readdirSync(server.data).includes('vault.sqlite'))
  absent(disk())
  const {DatabaseSync}=await import('node:sqlite')
  const inspect=()=>{
    const db=new DatabaseSync(join(server.data,'vault.sqlite'),{readOnly:true})
    try{
      const seals=db.prepare('SELECT user_id, seal FROM vault_seals ORDER BY user_id').all()
      assert.equal(seals.length,3)
      for(const row of seals){
        const seal=JSON.parse(row.seal)
        assert.ok(isSealRecord(seal))
        assert.deepEqual(Object.keys(seal).sort(),['inbox_private_sealed','inbox_public_key','kdf','key_check','recovery_wrapped_dek','v','wrapped_dek'])
      }
      const rows=db.prepare('SELECT user_id, secrets, revision FROM vault_secrets ORDER BY user_id').all()
      assert.deepEqual(rows.map(row=>row.user_id),[ada.id,bob.id].sort())
      for(const row of rows){
        assert.ok(isCipherBlob(JSON.parse(row.secrets)))
        assert.deepEqual(Object.keys(JSON.parse(row.secrets)).sort(),['ciphertext','iv','tag'])
      }
      assert.deepEqual(db.prepare('SELECT key, value FROM vault_meta').all().map(row=>[row.key,row.value]),[['app','main']])
    }finally{db.close()}
  }
  inspect()

  // Sealed records are on disk, so a restart keeps them. The unlocked marker is memory and is gone.
  await server.restart()
  const after=await read(await send('GET','/vault',undefined,ada.token))
  assert.deepEqual([after.exists,after.unlocked,after.app],[true,false,'main'])
  assert.deepEqual(after.seal,second.seal)
  const third=await open(ada,changed)
  assert.deepEqual(third.secrets,{GITHUB_TOKEN:plaintext})
  // Add a second secret after the restart and read both back.
  const more=await sealer.sealSecrets(third.key,{...third.secrets,SMTP_PASSWORD:'p4ss-'+leak},ada.id)
  assert.equal((await read(await send('PUT','/vault/secrets',{secrets:more,revision:third.revision},ada.token))).revision,2)
  assert.deepEqual((await open(ada,changed)).secrets,{GITHUB_TOKEN:plaintext,SMTP_PASSWORD:'p4ss-'+leak})
  assert.equal((await send('POST','/vault/unlock',{dek:bytesToBase64(third.key)},ada.token)).status,200)
  assert.equal((await client(cy).unlock({passphrase:'cy has a long passphrase 5'})).unlocked,true)
  assert.equal((await send('GET','/vault/secrets')).status,401)
  absent(disk())
  inspect()
  // A sealed record opens only under the app name it was made with, so a new program title keeps the stored name.
  const settings=join(server.api,'app.json')
  writeFileSync(settings,JSON.stringify({...JSON.parse(readFileSync(settings,'utf8')),title:'Renamed program'}))
  await server.restart()
  assert.equal((await read(await send('GET','/vault',undefined,ada.token))).app,'main')
  assert.deepEqual((await open(ada,changed)).secrets,{GITHUB_TOKEN:plaintext,SMTP_PASSWORD:'p4ss-'+leak})
  // The program itself still runs beside the vault.
  assert.deepEqual((await (await server.post('/run',{input:'one two three'})).json()).outputs,[{label:'Words',value:3}])
})

// Without auth() in the program there are no accounts, so every vault route says how to add them.
await withServer('import { vault } from "sealed-secrets-tavi"\nconst text = await readText()\nvault({path: "/keys/vault"})\nprint("Words", text.words())\n',{VAULT_APP:''},async server=>{
  for(const [method,path] of [['GET','/keys/vault'],['POST','/keys/vault'],['PUT','/keys/vault'],['POST','/keys/vault/unlock'],['POST','/keys/vault/lock'],['GET','/keys/vault/secrets'],['PUT','/keys/vault/secrets'],['GET','/keys/vault/ui'],['GET','/keys/vault/ui.js'],['GET','/keys/vault/card'],['GET','/keys/vault/assets/seal.js'],['GET','/keys/vault/nothing']]){
    const reply=await fetch(server.url+path,{method,headers:{authorization:'Bearer anything','content-type':'application/json'},body:method==='GET'?undefined:'{}'})
    assert.equal(reply.status,501,method+' '+path)
    const body=await reply.json()
    assert.equal(body.code,'auth_missing')
    assert.ok(body.error.includes('auth()')&&body.error.includes('"auth-system-tavi"'),body.error)
  }
  // The setting moved the routes, and the rest of the server is untouched.
  assert.equal((await server.get('/vault')).status,404)
  assert.equal((await server.get('/keys')).status,404)
  assert.equal((await server.get('/health')).status,200)
  assert.deepEqual((await (await server.post('/run',{input:'one two'})).json()).outputs,[{label:'Words',value:2}])
})

// VAULT_APP names the app, and the path setting moves every route and the links in the page and the card.
await withServer(program('vault({path: "/me/keys"})'),{AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:'',VAULT_APP:'custom-app'},async server=>{
  const {user,tokens}=await (await server.post('/auth/register',{email:'eve@example.com',password:'Correct-Horse-9'})).json()
  const headers={authorization:'Bearer '+tokens.accessToken}
  const state=await (await server.get('/me/keys',headers)).json()
  assert.deepEqual([state.app,state.userId,state.exists],['custom-app',user.id,false])
  const sealer=createSealer({app:'custom-app'}),made=await sealer.createSeal('eve has a long passphrase 3',user.id)
  assert.equal((await server.post('/me/keys',{seal:made.seal},headers)).status,201)
  assert.equal((await server.post('/me/keys/unlock',{dek:bytesToBase64(made.dek)},headers)).status,200)
  // A key made under another app name does not pass the check.
  const other=await createSealer({app:'main'}).createSeal('eve has a long passphrase 3',user.id)
  assert.equal((await server.post('/me/keys/unlock',{dek:bytesToBase64(other.dek)},headers)).status,403)
  assert.ok((await (await server.get('/me/keys/ui')).text()).includes('data-base="/me/keys" data-app="custom-app"'))
  assert.ok((await (await server.get('/me/keys/card',headers)).text()).includes('data-endpoint="/me/keys"'))
  assert.equal((await server.get('/me/keys/assets/seal.js')).status,200)
  assert.equal((await server.get('/vault',headers)).status,404)
})

console.log('PASS • vault: sealed records and secrets stored as ciphertext only, create, unlock, lock, passphrase change and recovery key through the package client, account isolation, 401 signed out, 501 without auth, page and browser files, restart, app name kept')
