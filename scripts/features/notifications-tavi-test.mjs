// notifications-tavi: Web Push from the generated API server, checked against a local stand-in for a
// browser push service. The stand-in speaks HTTPS because the feature only accepts https endpoints. Its
// certificate is made here with openssl and trusted by the server through NODE_EXTRA_CA_CERTS.
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {createECDH,createDecipheriv,createPublicKey,hkdfSync,randomBytes,verify} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:https'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import vm from 'node:vm'
import {compile} from '../../src/compiler.mjs'
import {modules} from '../../src/modules.mjs'
import {generateVapidKeys} from '../../src/vendor/notifications/src/server.js'
import {withServer} from './_harness.mjs'

const b64=text=>Buffer.from(text,'base64url')
const wait=ms=>new Promise(done=>setTimeout(done,ms))
async function until(check,ms=5000){
  for(const end=Date.now()+ms;Date.now()<end;await wait(20))if(check())return
  assert.fail('Timed out waiting for a push')
}

// The module, its example and the vendored package.
const pkg=modules.find(m=>m.name==='notifications-tavi')
assert.deepEqual(compile(pkg.example).features,[{name:'notifications-tavi',options:{path:'/push',onRun:true},items:{}}])
assert.deepEqual(compile('import { notifications } from "notifications-tavi"\nnotifications()\nprint("A", 1)').features[0].options,{})
for(const [source,message] of [['notifications({color: 1})',/Unknown notifications setting color/],['notifications({path: 5})',/Use a string for path/],
  ['notifications({onRun: "yes"})',/Use a boolean for onRun/],['notifications({}, {a: 1})',/one argument/]])
  assert.throws(()=>compile('import { notifications } from "notifications-tavi"\n'+source+'\nprint("A", 1)'),message)
const upstream=JSON.parse(readFileSync('src/vendor/notifications/package.json','utf8'))
assert.equal(upstream.version,pkg.upstream['@profullstack/notifications'])
assert.equal(upstream.license,'MIT')
assert.match(readFileSync('src/vendor/notifications/LICENSE','utf8'),/MIT License/)

// RFC 8291: what a browser does with the body of a push, given its own private key and auth secret.
function decrypt(device,body){
  const salt=body.subarray(0,16),size=body.readUInt32BE(16),length=body[20]
  const sender=body.subarray(21,21+length),sealed=body.subarray(21+length)
  assert.equal(size,4096)
  assert.equal(length,65)
  const secret=device.curve.computeSecret(sender)
  const ikm=Buffer.from(hkdfSync('sha256',secret,device.auth,Buffer.concat([Buffer.from('WebPush: info\0'),device.curve.getPublicKey(),sender]),32))
  const key=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16))
  const nonce=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12))
  const opener=createDecipheriv('aes-128-gcm',key,nonce)
  opener.setAuthTag(sealed.subarray(sealed.length-16))
  const padded=Buffer.concat([opener.update(sealed.subarray(0,sealed.length-16)),opener.final()])
  let end=padded.length
  while(end>0&&padded[end-1]===0)end--
  assert.equal(padded[end-1],2,'the last record ends with the 0x02 delimiter')
  return padded.subarray(0,end-1).toString('utf8')
}

// RFC 8292: the Authorization header proves the sender holds the private half of the key browsers subscribed with.
function checkVapid(header,keys,origin,subject){
  const found=/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header??'')
  assert.ok(found,'Authorization is a vapid header')
  const [,head,claims,signature,key]=found
  assert.equal(key,keys.publicKey)
  assert.deepEqual(JSON.parse(b64(head)),{typ:'JWT',alg:'ES256'})
  const point=b64(keys.publicKey)
  const publicKey=createPublicKey({key:{kty:'EC',crv:'P-256',x:point.subarray(1,33).toString('base64url'),y:point.subarray(33).toString('base64url')},format:'jwk'})
  assert.ok(verify('sha256',Buffer.from(head+'.'+claims),{key:publicKey,dsaEncoding:'ieee-p1363'},b64(signature)),'the ES256 signature verifies')
  const body=JSON.parse(b64(claims)),now=Date.now()/1000
  assert.equal(body.aud,origin)
  assert.equal(body.sub,subject)
  assert.ok(body.exp>now&&body.exp<=now+24*3600+5,'exp is within 24 hours')
}

const scratch=mkdtempSync(join(tmpdir(),'tavi-push-'))
const keys=generateVapidKeys(),other=generateVapidKeys()
const subject='mailto:owner@example.com',admin='owner-token-'+randomBytes(12).toString('hex')
const noKeys={VAPID_PUBLIC_KEY:'',NEXT_PUBLIC_VAPID_PUBLIC_KEY:'',PUBLIC_VAPID_KEY:'',VAPID_PUBLIC:'',VAPID_PRIVATE_KEY:'',PRIVATE_VAPID_KEY:'',VAPID_PRIVATE:'',VAPID_SUBJECT:''}
const owner={authorization:'Bearer '+admin}
let service
try{
  execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','2','-subj','/CN=127.0.0.1',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout',join(scratch,'key.pem'),'-out',join(scratch,'cert.pem')],{stdio:'pipe'})
  // The stand-in: each device is a path. It checks every request the way a push service and a browser would.
  const devices=new Map(),problems=[],held=[]
  service=createServer({key:readFileSync(join(scratch,'key.pem')),cert:readFileSync(join(scratch,'cert.pem'))},async(req,res)=>{
    const chunks=[]
    for await(const chunk of req)chunks.push(chunk)
    const device=devices.get(req.url)
    if(!device){res.writeHead(404);return res.end()}
    device.hits++
    if(device.mode==='gone'){res.writeHead(410);return res.end()}
    if(device.mode==='hang')return held.push(res)
    if(device.mode==='redirect'){res.writeHead(307,{location:origin+'/laptop'});return res.end()}
    try{
      assert.equal(req.method,'POST')
      checkVapid(req.headers.authorization,keys,origin,subject)
      assert.equal(req.headers.ttl,'86400')
      assert.equal(req.headers['content-encoding'],'aes128gcm')
      assert.equal(req.headers['content-type'],'application/octet-stream')
      assert.equal(req.headers.urgency,'normal')
      device.received.push(JSON.parse(decrypt(device,Buffer.concat(chunks))))
      res.writeHead(201)
    }catch(e){
      problems.push(e)
      res.writeHead(400)
    }
    res.end()
  })
  service.listen(0,'127.0.0.1')
  await once(service,'listening')
  const origin='https://127.0.0.1:'+service.address().port
  // A subscription the way a browser makes one: a P-256 key pair and a 16-byte auth secret.
  const device=(name,mode='ok')=>{
    const curve=createECDH('prime256v1'),auth=randomBytes(16)
    curve.generateKeys()
    const made={curve,auth,mode,hits:0,received:[],subscription:{endpoint:origin+'/'+name,keys:{p256dh:curve.getPublicKey().toString('base64url'),auth:auth.toString('base64url')}}}
    devices.set('/'+name,made)
    return made
  }
  const env={...noKeys,VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_SUBJECT:subject,TAVI_ADMIN_TOKEN:admin,
    NODE_EXTRA_CA_CERTS:join(scratch,'cert.pem'),AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''}
  // Start server.mjs directly: resolves to its address, or to how it exited and what it wrote.
  const launch=async(api,extra)=>{
    const child=spawn(process.execPath,['server.mjs'],{cwd:api,env:{...process.env,PORT:'0',...extra},stdio:['ignore','pipe','pipe']})
    let out='',err=''
    child.stdout.on('data',chunk=>out+=chunk)
    child.stderr.on('data',chunk=>err+=chunk)
    const exited=once(child,'exit')
    while(child.exitCode===null&&!/http:\/\/[\d.]+:\d+/.test(out))await Promise.race([exited,wait(20)])
    return {url:/http:\/\/[\d.]+:\d+/.exec(out)?.[0],code:child.exitCode,err,stop:async()=>{if(child.exitCode===null){child.kill();await exited}}}
  }

  const program='import { auth } from "auth-system-tavi"\nimport { notifications } from "notifications-tavi"\nconst text = await readText()\n'+
    'notifications({path: "/push", onRun: true})\nauth()\nprint("Words", text.words())\n'
  await withServer(program,{...env,PUSH_ALLOW_PRIVATE:'1'},async server=>{
    const {DatabaseSync}=await import('node:sqlite')
    const stored=()=>{
      const db=new DatabaseSync(join(server.data,'push.sqlite'),{readOnly:true})
      const rows=db.prepare('SELECT endpoint, account FROM push_subscriptions ORDER BY created, endpoint').all().map(row=>[row.endpoint.slice(origin.length+1),row.account])
      db.close()
      return rows
    }
    // The key route answers in the form the package's client reads.
    const key=await server.get('/push/key')
    assert.equal(key.status,200)
    assert.match(key.headers.get('content-type'),/application\/json/)
    assert.deepEqual(await key.json(),{publicKey:keys.publicKey})
    // The two JavaScript routes serve the vendored files, which sync copied without a change.
    for(const name of ['client.js','sw.js','sw-classic.js','server.js'])
      assert.equal(readFileSync(join(server.api,'vendor/notifications/src',name),'utf8'),readFileSync('src/vendor/notifications/src/'+name,'utf8'),name)
    const client=await server.get('/push/client.js')
    assert.equal(client.status,200)
    assert.match(client.headers.get('content-type'),/^text\/javascript/)
    assert.equal(await client.text(),readFileSync('src/vendor/notifications/src/client.js','utf8'))
    const worker=await server.get('/push/sw.js')
    assert.equal(worker.status,200)
    assert.match(worker.headers.get('content-type'),/^text\/javascript/)
    assert.equal(worker.headers.get('service-worker-allowed'),'/')
    const script=await worker.text()
    assert.ok(script.startsWith(readFileSync('src/vendor/notifications/src/sw-classic.js','utf8')))
    // Run as a service worker would run it, the file installs the package's two handlers.
    const listeners={},shown=[]
    const self={addEventListener:(type,fn)=>{listeners[type]=fn},registration:{showNotification:async(title,options)=>{shown.push([title,options.body,options.data.url])}}}
    vm.runInNewContext(script,{self})
    assert.deepEqual(Object.keys(listeners).sort(),['notificationclick','push'])
    assert.equal((await server.get('/push/nothing')).status,404)
    assert.equal((await server.get('/health')).status,200)

    // Subscribe, subscribe again, and what is refused.
    const phone=device('phone'),laptop=device('laptop'),old=device('old','gone')
    const first=await server.post('/push/subscribe',phone.subscription)
    assert.equal(first.status,201)
    assert.deepEqual(await first.json(),{subscribed:true,created:true,account:false})
    const again=await server.post('/push/subscribe',phone.subscription)
    assert.equal(again.status,200)
    assert.equal((await again.json()).created,false)
    assert.deepEqual(stored(),[['phone',null]])
    for(const bad of [{},{endpoint:'http://example.com/x',keys:phone.subscription.keys},{endpoint:origin+'/x',keys:{p256dh:'AAAA',auth:phone.subscription.keys.auth}},{endpoint:origin+'/x',keys:{p256dh:phone.subscription.keys.p256dh,auth:'AAAA'}}])
      assert.equal((await server.post('/push/subscribe',bad)).status,400)
    assert.equal((await fetch(server.url+'/push/subscribe',{method:'POST',headers:{'content-type':'application/json'},body:'{'})).status,400)
    // A signed-in caller's subscription belongs to the account.
    const account=await (await server.post('/auth/register',{email:'ada@example.com',password:'Correct-Horse-9',name:'Ada'})).json()
    const signed={authorization:'Bearer '+account.tokens.accessToken}
    assert.deepEqual(await (await server.post('/push/subscribe',laptop.subscription,signed)).json(),{subscribed:true,created:true,account:true})
    assert.equal((await server.post('/push/subscribe',old.subscription)).status,201)
    assert.deepEqual(stored().sort(),[['laptop',account.user.id],['old',null],['phone',null]])

    // Only the owner sends.
    const note={title:'You are live',body:'Tap to open',url:'/live'}
    assert.equal((await server.post('/push/send',note)).status,403)
    assert.equal((await server.post('/push/send',note,signed)).status,403)
    assert.equal((await server.post('/push/send',note,{authorization:'Bearer '+admin+'x'})).status,403)
    assert.equal(phone.hits+laptop.hits+old.hits,0)
    for(const bad of [{body:'No title'},{title:'',body:''},{title:'T',body:5},{title:'T',body:'B',url:'javascript:alert(1)'},{title:'T',body:'B',url:'//evil.example'},{title:'T',body:'B',account:7}])
      assert.equal((await server.post('/push/send',bad,owner)).status,400)
    // To everyone: two arrive, and the one the push service calls gone is deleted.
    const all=await server.post('/push/send',note,owner)
    assert.equal(all.status,200)
    assert.deepEqual(await all.json(),{sent:2,failed:1,removed:1})
    assert.deepEqual(problems,[])
    assert.deepEqual(phone.received,[note])
    assert.deepEqual(laptop.received,[note])
    assert.equal(old.hits,1)
    assert.deepEqual(stored().sort(),[['laptop',account.user.id],['phone',null]])
    // The decrypted message is what the service worker shows.
    const waiting=[]
    listeners.push({data:{text:()=>JSON.stringify(phone.received[0])},waitUntil:promise=>waiting.push(promise)})
    await Promise.all(waiting)
    assert.deepEqual(shown,[['You are live','Tap to open','/live']])
    // To one account.
    const one={title:'Only Ada',body:'Hello'}
    assert.deepEqual(await (await server.post('/push/send',{...one,account:account.user.id},owner)).json(),{sent:1,failed:0,removed:0})
    assert.deepEqual(laptop.received.at(-1),one)
    assert.equal(phone.received.length,1)
    assert.deepEqual(await (await server.post('/push/send',{...one,account:'nobody'},owner)).json(),{sent:0,failed:0,removed:0})
    // Unsubscribe by endpoint.
    assert.equal((await server.post('/push/unsubscribe',{})).status,400)
    assert.deepEqual(await (await server.post('/push/unsubscribe',{endpoint:phone.subscription.endpoint})).json(),{removed:true})
    assert.deepEqual(await (await server.post('/push/unsubscribe',{endpoint:phone.subscription.endpoint})).json(),{removed:false})
    assert.deepEqual(await (await server.post('/push/send',note,owner)).json(),{sent:1,failed:0,removed:0})
    assert.equal(phone.received.length,1)
    assert.equal(laptop.received.length,3)

    // onRun: a signed-in run notifies the account with the title and the first printed result.
    const ran=await (await server.post('/run',{input:'one two three'},signed)).json()
    assert.deepEqual(ran.outputs,[{label:'Words',value:3}])
    await until(()=>laptop.received.length===4)
    assert.deepEqual(laptop.received[3],{title:ran.title,body:'Words: 3'})
    // A run by nobody notifies nobody.
    assert.equal((await server.post('/run',{input:'one two'})).status,200)
    await wait(300)
    assert.equal(laptop.received.length,4)
    // A push service that never answers, and one that is not there, neither fail nor delay the run.
    const stuck=device('stuck','hang')
    await server.post('/push/subscribe',stuck.subscription,signed)
    await server.post('/push/subscribe',{...device('nowhere').subscription,endpoint:'https://127.0.0.1:1/nowhere'},signed)
    const before=Date.now()
    const slow=await server.post('/run',{input:'one'},signed)
    assert.equal(slow.status,200)
    assert.deepEqual((await slow.json()).outputs,[{label:'Words',value:1}])
    assert.ok(Date.now()-before<2000,'the run did not wait for the push')
    await until(()=>stuck.hits===1&&laptop.received.length===5)
    assert.deepEqual(problems,[])

    // Subscriptions are on disk: a restart keeps them.
    await server.post('/push/unsubscribe',{endpoint:stuck.subscription.endpoint})
    await server.post('/push/unsubscribe',{endpoint:'https://127.0.0.1:1/nowhere'})
    await server.restart()
    assert.deepEqual(stored(),[['laptop',account.user.id]])
    assert.deepEqual(await (await server.post('/push/send',{...one,account:account.user.id},owner)).json(),{sent:1,failed:0,removed:0})
    assert.equal(laptop.received.length,6)
    assert.deepEqual(problems,[])
    // A push service that answers with a redirect is not followed to the new address.
    const detour=device('detour','redirect')
    await server.post('/push/subscribe',detour.subscription)
    assert.deepEqual(await (await server.post('/push/send',note,owner)).json(),{sent:1,failed:1,removed:0})
    assert.equal(detour.hits,1)
    assert.equal(laptop.received.length,7)
    assert.deepEqual(problems,[])

    // A server that cannot work says why at start, in a sentence, without the private key.
    const data={TAVI_DATA_DIR:''}
    for(const [extra,sentence] of [
      [{...env,VAPID_PRIVATE_KEY:''},'Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY. Only one of them is set.'],
      [{...env,VAPID_PRIVATE_KEY:other.privateKey},'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not one P-256 key pair in base64url.'],
      [{...env,VAPID_PUBLIC_KEY:'not-a-key'},'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not one P-256 key pair in base64url.'],
      [{...env,VAPID_SUBJECT:''},'Set VAPID_SUBJECT to a mailto: address or an https: URL.'],
      [{...env,VAPID_SUBJECT:'http://example.com'},'Set VAPID_SUBJECT to a mailto: address or an https: URL.']]){
      const failed=await launch(server.api,{...extra,...data})
      assert.equal(failed.url,undefined,sentence)
      assert.equal(failed.code,1,sentence)
      assert.ok(failed.err.includes(sentence),sentence)
      assert.ok(!failed.err.includes(keys.privateKey)&&!failed.err.includes(other.privateKey),'no private key in the log')
    }
    // The compiler lets any string through as path, so the server checks its shape.
    const config=JSON.parse(readFileSync(join(server.api,'app.json'),'utf8'))
    for(const path of ['push','/push/','/Push','/a//b','/run','/push/../x']){
      config.features.find(f=>f.name==='notifications-tavi').options.path=path
      writeFileSync(join(server.api,'app.json'),JSON.stringify(config))
      const failed=await launch(server.api,{...env,...data})
      assert.equal(failed.code,1,path)
      assert.ok(failed.err.includes('Use a notifications path such as "/push"'),path)
    }
    // Another path moves every route.
    config.features.find(f=>f.name==='notifications-tavi').options.path='/api/alerts'
    writeFileSync(join(server.api,'app.json'),JSON.stringify(config))
    const moved=await launch(server.api,{...env,...data})
    try{
      assert.equal((await fetch(moved.url+'/api/alerts/key')).status,200)
      assert.equal((await fetch(moved.url+'/push/key')).status,404)
    }finally{await moved.stop()}
  })

  // Without PUSH_ALLOW_PRIVATE, and without auth in the program.
  await withServer('import { notifications } from "notifications-tavi"\nnotifications()\nprint("A", 1)\n',{...env,PUSH_ALLOW_PRIVATE:''},async server=>{
    const sample=device('sample')
    const at=endpoint=>server.post('/push/subscribe',{...sample.subscription,endpoint},owner)
    // Private, loopback, link-local and other inside addresses are refused, however they are written.
    for(const endpoint of [sample.subscription.endpoint,'https://127.0.0.1/x','https://localhost/x','https://app.localhost/x','https://[::1]/x','https://10.0.0.5/x','https://172.16.3.4/x',
      'https://192.168.1.1/x','https://169.254.169.254/latest','https://100.64.0.1/x','https://0.0.0.0/x','https://2130706433/x','https://0x7f.1/x',
      'https://[fe80::1]/x','https://[fd00::1]/x','https://[::ffff:127.0.0.1]/x','https://intranet/x','https://printer.local/x']){
      const reply=await at(endpoint)
      assert.equal(reply.status,400,endpoint)
      assert.equal((await reply.json()).error.message,'The endpoint has to be a public https address.',endpoint)
    }
    assert.equal(sample.hits,0)
    // A public address is accepted. With no accounts in the program it is anonymous whatever the caller sends.
    const reply=await at('https://93.184.216.34/x')
    assert.equal(reply.status,201)
    assert.equal((await reply.json()).account,false)
    assert.deepEqual(await (await server.post('/push/unsubscribe',{endpoint:'https://93.184.216.34/x'})).json(),{removed:true})
    assert.deepEqual(await (await server.post('/push/send',{title:'T',body:'B'},owner)).json(),{sent:0,failed:0,removed:0})
    assert.equal((await server.post('/run',{input:'x'})).status,200)

    // Without keys the routes say which variables to set, and no key is made up.
    const bare=await launch(server.api,{...noKeys,TAVI_ADMIN_TOKEN:admin,TAVI_DATA_DIR:''})
    try{
      assert.ok(bare.url,bare.err)
      const key=await fetch(bare.url+'/push/key')
      assert.equal(key.status,501)
      const {error}=await key.json()
      for(const name of ['VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'])assert.ok(error.message.includes(name),name)
      const post=(path,body,headers={})=>fetch(bare.url+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)})
      assert.equal((await post('/push/subscribe',{...sample.subscription,endpoint:'https://93.184.216.34/x'})).status,501)
      assert.equal((await post('/push/send',{title:'T',body:'B'})).status,403)
      assert.equal((await post('/push/send',{title:'T',body:'B'},owner)).status,501)
      assert.equal((await fetch(bare.url+'/push/client.js')).status,200)
      assert.equal((await post('/run',{input:'x'})).status,200)
    }finally{await bare.stop()}
  })
  for(const res of held)res.destroy()
}finally{
  service?.closeAllConnections()
  service?.close()
  rmSync(scratch,{recursive:true,force:true})
}
console.log('PASS • notifications: VAPID signature and RFC 8291 decryption at a local push service, key route, subscribe, duplicate and unsubscribe, send to everyone and to one account, gone subscriptions deleted, owner-only send, private endpoints refused, 501 without keys, onRun with accounts, served worker and client, restart, start failures')
