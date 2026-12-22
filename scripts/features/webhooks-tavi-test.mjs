// The webhooks feature against the real generated server and a receiver on 127.0.0.1.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {withServer} from './_harness.mjs'
import {compile} from '../../src/compiler.mjs'
import {modules} from '../../src/modules.mjs'
import {verifySignature} from '../../src/vendor/webhooks/src/index.js'

const pkg=modules.find(m=>m.name==='webhooks-tavi')
assert.deepEqual(compile(pkg.example).features,[{name:'webhooks-tavi',options:{path:'/webhooks'},items:{}}])
assert.deepEqual(compile('import { webhooks } from "@profullstack/webhooks"\nwebhooks()\nprint("A", 1)').features,[{name:'webhooks-tavi',options:{},items:{}}])
for(const [source,message] of [['webhooks({color: 1})',/Unknown webhooks setting color/],['webhooks({path: 5})',/Use a string for path/],['webhooks({}, {a: 1})',/one argument/],['webhooks()\nwebhooks()',/Only one webhooks/]])
  assert.throws(()=>compile('import { webhooks } from "webhooks-tavi"\n'+source+'\nprint("A", 1)'),message)

// The receiver keeps every request by path. /fail answers 500 after a pause, every other path 204.
const received=[]
const receiver=createServer(async(req,res)=>{
  const chunks=[]
  for await(const chunk of req)chunks.push(chunk)
  received.push({path:req.url,headers:req.headers,body:Buffer.concat(chunks).toString('utf8')})
  if(req.url==='/fail'){
    await new Promise(done=>setTimeout(done,1500))
    res.writeHead(500).end()
  }else res.writeHead(204).end()
})
receiver.listen(0,'127.0.0.1')
await once(receiver,'listening')
const sink='http://127.0.0.1:'+receiver.address().port
const at=(path,type)=>received.filter(r=>r.path===path&&(!type||r.headers['webhook-event']===type))
const sleep=ms=>new Promise(done=>setTimeout(done,ms))
async function until(check,what){
  for(const end=Date.now()+30000;Date.now()<end;await sleep(50)){
    const value=await check()
    if(value)return value
  }
  assert.fail('Timed out waiting for '+what)
}
const ADMIN='test-owner-token-0123456789abcdef'
const env={TAVI_ADMIN_TOKEN:ADMIN,WEBHOOKS_ALLOW_PRIVATE:'1',AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''}
const program='import { webhooks } from "webhooks-tavi"\nconst text = await readText()\nwebhooks({path: "/webhooks"})\nprint("Words", text.words())\n'
const client=server=>(method,path,body,token)=>fetch(server.url+path,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined})
const message=async reply=>(await reply.json()).error.message
const signed=(request,secret)=>verifySignature({headers:request.headers,body:request.body,secret}).ok

try{
  await withServer(program,env,async server=>{
    const call=client(server)
    // No credentials, and a token that is not the owner's.
    const anonymous=await call('GET','/webhooks')
    assert.equal(anonymous.status,401)
    assert.match(await message(anonymous),/^Send Authorization: Bearer TOKEN/)
    const stranger=await call('POST','/webhooks',{url:sink+'/ok'},'not-the-owner-token-0123456789')
    assert.equal(stranger.status,403)
    assert.match(await message(stranger),/may not manage webhooks/)
    assert.equal((await call('GET','/webhooks/deliveries')).status,401)

    // Creating an endpoint returns its secret. No later read shows it again.
    const made=await call('POST','/webhooks',{url:sink+'/ok',events:['run.*'],description:'Every run'},ADMIN)
    assert.equal(made.status,201)
    assert.equal(made.headers.get('cache-control'),'no-store')
    const ok=await made.json()
    assert.ok(/^whsec_.{40,}$/.test(ok.secret),'a whsec_ secret')
    assert.deepEqual([ok.endpoint.url,ok.endpoint.events,ok.endpoint.enabled],[sink+'/ok',['run.*'],true])
    const listed=await (await call('GET','/webhooks',null,ADMIN)).json()
    assert.deepEqual(listed.event_types,['run.completed','webhook.test'])
    assert.deepEqual(listed.endpoints.map(e=>e.id),[ok.endpoint.id])
    const one=await call('GET','/webhooks/'+ok.endpoint.id,null,ADMIN)
    assert.ok(!(JSON.stringify(listed)+await one.text()).includes('whsec_'),'no secret after creation')
    const again=await call('GET','/webhooks/'+ok.endpoint.id+'/secret',null,ADMIN)
    assert.equal(again.status,404)
    assert.match(await message(again),/shown once/)

    // An endpoint that only wants test events, one that fails, and a filter that matches nothing.
    const quiet=await (await call('POST','/webhooks',{url:sink+'/quiet',events:['webhook.test']},ADMIN)).json()
    const failing=await (await call('POST','/webhooks',{url:sink+'/fail'},ADMIN)).json()
    const unknown=await call('POST','/webhooks',{url:sink+'/ok',events:['invoice.paid']},ADMIN)
    assert.equal(unknown.status,400)
    assert.match(await message(unknown),/^No event matches invoice\.paid/)
    assert.equal((await call('POST','/webhooks',{url:'not a url'},ADMIN)).status,400)
    assert.equal((await call('GET','/webhooks/wh_missing',null,ADMIN)).status,404)

    // A run answers at once although one endpoint takes 1.5 seconds to fail.
    const started=Date.now()
    const ran=await server.post('/run',{input:'one two three'})
    assert.equal(ran.status,200)
    const result=await ran.json()
    assert.ok(Date.now()-started<1000,'the run did not wait for the receiver')
    assert.deepEqual(result.outputs,[{label:'Words',value:3}])

    // The receiver verifies the delivery with the package's own function and the endpoint secret.
    const [delivery]=await until(()=>at('/ok').length&&at('/ok'),'the run.completed delivery')
    assert.ok(signed(delivery,ok.secret),'the signature verifies')
    assert.ok(!signed(delivery,failing.secret),'another secret does not verify')
    assert.ok(!verifySignature({headers:delivery.headers,body:delivery.body+' ',secret:ok.secret}).ok,'a changed body does not verify')
    assert.equal(delivery.headers['webhook-event'],'run.completed')
    const event=JSON.parse(delivery.body)
    assert.deepEqual([event.specversion,event.type,event.id],['1.0','run.completed',delivery.headers['webhook-id']])
    assert.deepEqual(event.data,{title:result.title,outputs:[{label:'Words',value:3}]})

    // The failure is in the delivery log and will be retried. The delivered one is there too.
    const log=async id=>(await (await call('GET','/webhooks/'+id+'/deliveries',null,ADMIN)).json()).deliveries
    const [failed]=await until(async()=>{const rows=await log(failing.endpoint.id);return rows[0]?.attempts?rows:null},'the failed attempt in the log')
    assert.deepEqual([failed.event_type,failed.status,failed.attempts,failed.last_status],['run.completed','pending',1,500])
    assert.ok(failed.next_at&&failed.last_error)
    assert.deepEqual(failed.payload.data,event.data)
    assert.deepEqual((await log(ok.endpoint.id)).map(d=>[d.status,d.attempts,d.last_status,d.event_id]),[['delivered',1,204,event.id]])
    assert.equal((await (await call('GET','/webhooks/'+failing.endpoint.id,null,ADMIN)).json()).failures,1)
    assert.equal(at('/fail').length,1)

    // The filter is respected: the run did not reach the endpoint that asked for test events only.
    assert.equal(at('/quiet').length,0)
    assert.deepEqual(await log(quiet.endpoint.id),[])
    const test=await (await call('POST','/webhooks/'+quiet.endpoint.id+'/test',null,ADMIN)).json()
    assert.deepEqual([test.ok,test.status],[true,204])
    assert.deepEqual(at('/quiet').map(r=>[r.headers['webhook-event'],signed(r,quiet.secret)]),[['webhook.test',true]])

    // Update, rotate and delete. After a rotation only the new secret verifies.
    const patched=await call('PATCH','/webhooks/'+ok.endpoint.id,{description:'Changed'},ADMIN)
    assert.equal((await patched.json()).description,'Changed')
    const rotated=await (await call('POST','/webhooks/'+ok.endpoint.id+'/rotate',null,ADMIN)).json()
    assert.ok(/^whsec_/.test(rotated.secret)&&rotated.secret!==ok.secret,'a new secret')
    assert.equal((await call('DELETE','/webhooks/'+quiet.endpoint.id,null,ADMIN)).status,200)
    assert.equal((await call('GET','/webhooks/'+quiet.endpoint.id,null,ADMIN)).status,404)
    assert.equal((await server.post('/run',{input:'four five'})).status,200)
    const second=(await until(()=>at('/ok').length>1&&at('/ok'),'the second delivery'))[1]
    assert.ok(signed(second,rotated.secret)&&!signed(second,ok.secret),'only the rotated secret verifies')

    // Endpoints and the log are on disk: a restart keeps them, and deliveries go on.
    await server.restart()
    const kept=await (await call('GET','/webhooks',null,ADMIN)).json()
    assert.deepEqual(kept.endpoints.map(e=>[e.id,e.description]),[[ok.endpoint.id,'Changed'],[failing.endpoint.id,'']])
    assert.equal((await log(ok.endpoint.id)).length,2)
    assert.equal((await server.post('/run',{input:'six'})).status,200)
    const third=(await until(()=>at('/ok').length>2&&at('/ok'),'the delivery after a restart'))[2]
    assert.ok(signed(third,rotated.secret),'the stored secret still signs')
    assert.deepEqual(JSON.parse(third.body).data.outputs,[{label:'Words',value:1}])
  })

  // Without WEBHOOKS_ALLOW_PRIVATE the package refuses http, loopback and private addresses.
  await withServer(program,{...env,WEBHOOKS_ALLOW_PRIVATE:''},async server=>{
    const call=client(server)
    for(const [url,reason] of [[sink+'/ok',/must be https/],['https://127.0.0.1/hook',/not on the public internet/],['https://10.0.0.5/hook',/not on the public internet/],
      ['https://[::1]/hook',/not on the public internet/],['https://localhost/hook',/not on the public internet/],['https://169.254.169.254/latest',/not on the public internet/]]){
      const reply=await call('POST','/webhooks',{url},ADMIN)
      assert.equal(reply.status,400,url)
      assert.match(await message(reply),reason,url)
    }
    assert.deepEqual((await (await call('GET','/webhooks',null,ADMIN)).json()).endpoints,[])
    assert.equal((await server.post('/run',{input:'a b'})).status,200)
  })

  // With accounts, each user manages and receives only their own. The owner's endpoints get every run.
  const withAccounts='import { auth } from "auth-system-tavi"\nimport { webhooks } from "webhooks-tavi"\nconst text = await readText()\nwebhooks()\nauth()\nprint("Words", text.words())\n'
  await withServer(withAccounts,env,async server=>{
    const call=client(server)
    const account=async email=>{
      const created=await (await server.post('/auth/register',{email,password:'Correct-Horse-9'})).json()
      const {tokens}=await (await server.post('/auth/login',{email,password:'Correct-Horse-9'})).json()
      return {id:created.user.id,token:tokens.accessToken}
    }
    const ada=await account('ada@example.com'),bob=await account('bob@example.com')
    const missing=await call('GET','/webhooks')
    assert.equal(missing.status,401)
    assert.match(await message(missing),/^Sign in first/)
    assert.equal((await call('POST','/webhooks',{url:sink+'/x'},ada.token+'x')).status,401)
    const mine=await (await call('POST','/webhooks',{url:sink+'/ada'},ada.token)).json()
    const theirs=await (await call('POST','/webhooks',{url:sink+'/bob'},bob.token)).json()
    const every=await (await call('POST','/webhooks',{url:sink+'/all'},ADMIN)).json()
    const ids=async(token,query='')=>(await (await call('GET','/webhooks'+query,null,token)).json()).endpoints.map(e=>e.id)
    assert.deepEqual(await ids(ada.token),[mine.endpoint.id])
    assert.deepEqual(await ids(bob.token),[theirs.endpoint.id])
    assert.deepEqual(await ids(ADMIN),[every.endpoint.id])
    // One account cannot read, change, test or delete what another registered, nor the owner's.
    for(const [method,path] of [['GET',''],['PATCH',''],['DELETE',''],['POST','/rotate'],['POST','/test'],['GET','/deliveries']])
      for(const id of [theirs.endpoint.id,every.endpoint.id])
        assert.equal((await call(method,'/webhooks/'+id+path,method==='PATCH'?{enabled:false}:null,ada.token)).status,404,method+' '+path)
    // A user cannot use the owner's account query. The owner can.
    assert.deepEqual(await ids(ada.token,'?account='+bob.id),[mine.endpoint.id])
    assert.deepEqual(await ids(ADMIN,'?account='+bob.id),[theirs.endpoint.id])
    assert.equal((await call('GET','/webhooks?account=a%20b',null,ADMIN)).status,400)

    // Ada's run reaches Ada and the owner with the same event, and not Bob.
    assert.equal((await call('POST','/run',{input:'one two'},ada.token)).status,200)
    const [forAda]=await until(()=>at('/ada').length&&at('/ada'),'the delivery to the account')
    const [forAll]=await until(()=>at('/all').length&&at('/all'),'the delivery to the owner')
    assert.ok(signed(forAda,mine.secret)&&signed(forAll,every.secret)&&!signed(forAda,every.secret),'each endpoint has its own secret')
    assert.equal(forAda.headers['webhook-id'],forAll.headers['webhook-id'])
    assert.deepEqual(JSON.parse(forAda.body).data,{title:JSON.parse(forAll.body).data.title,outputs:[{label:'Words',value:2}],account:ada.id})
    // A run by nobody in particular reaches the owner only, and names no account.
    assert.equal((await server.post('/run',{input:'one two three'})).status,200)
    const open=(await until(()=>at('/all').length>1&&at('/all'),'the delivery of an anonymous run'))[1]
    assert.equal(JSON.parse(open.body).data.account,undefined)
    await sleep(500)
    assert.deepEqual([at('/ada').length,at('/bob').length,at('/all').length],[1,0,2])
    const logged=async token=>(await (await call('GET','/webhooks/deliveries',null,token)).json()).deliveries.map(d=>d.endpoint_id)
    assert.deepEqual(await logged(ada.token),[mine.endpoint.id])
    assert.deepEqual(await logged(bob.token),[])
    assert.deepEqual(await logged(ADMIN),[every.endpoint.id,every.endpoint.id])
    // Sending a delivery again repeats the same event. Another account's delivery is not found.
    const [sent]=(await (await call('GET','/webhooks/deliveries',null,ada.token)).json()).deliveries
    assert.equal((await call('POST','/webhooks/deliveries/'+sent.id+'/retry',null,bob.token)).status,404)
    assert.equal((await call('POST','/webhooks/deliveries/'+sent.id+'/retry',null,ada.token)).status,202)
    const repeat=(await until(()=>at('/ada').length>1&&at('/ada'),'the repeated delivery'))[1]
    assert.equal(repeat.headers['webhook-id'],forAda.headers['webhook-id'])
    // The owner removes an account's endpoint.
    assert.equal((await call('DELETE','/webhooks/'+theirs.endpoint.id+'?account='+bob.id,null,ADMIN)).status,200)
    assert.deepEqual(await ids(bob.token),[])
  })
}finally{
  receiver.closeAllConnections()
  receiver.close()
}
console.log('PASS • webhooks: endpoint creation with a secret shown once, signed run.completed deliveries verified by the receiver, event filters, a failing receiver logged without failing the run, refusals without credentials and for private addresses, per-account endpoints and deliveries, sending again, rotation, deletion and restart')
