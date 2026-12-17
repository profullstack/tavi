import assert from 'node:assert/strict'
import {start} from '../src/http-server.mjs'
import {createServer,request} from 'node:http'
import {once} from 'node:events'
import {mkdtempSync,writeFileSync,mkdirSync,symlinkSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const base=mkdtempSync(join(tmpdir(),'tavi-http-test-')),root=join(base,'web')
mkdirSync(root);mkdirSync(join(root,'app'))
writeFileSync(join(root,'index.html'),'welcome')
writeFileSync(join(root,'app/index.html'),'inner')
writeFileSync(join(root,'test.wasm'),'abcdef')
writeFileSync(join(root,'.env'),'secret')
writeFileSync(join(base,'private.txt'),'private')
if(process.platform!=='win32')symlinkSync(join(base,'private.txt'),join(root,'leak'))
let servers=[]
const upstream=createServer(async(req,res)=>{
  if(req.url==='/slow')return
  const body=[]
  for await(const chunk of req)body.push(chunk)
  res.writeHead(201,{'content-type':'application/json','connection':'remove-me','remove-me':'gone'})
  res.end(JSON.stringify({url:req.url,method:req.method,body:Buffer.concat(body).toString(),ip:req.headers['x-forwarded-for'],bad:req.headers['x-ignore']}))
})
try{
  upstream.listen(0,'127.0.0.1')
  await once(upstream,'listening')
  const dest='http://127.0.0.1:'+upstream.address().port
  servers=await start(['0','--quiet','--directory',root,'--proxy','/api='+dest,'--proxy','/api/v2='+dest+'/base','--spa','--timeout','1'])
  const port=servers[0].address().port
  await assert.rejects(start([String(port),'-b','127.0.0.1','-d',root]),/pass 0/)
  const auto=await start(['--quiet','-d',root])
  assert.ok(auto[0].address().port>0&&auto[0].address().port!==port)
  assert.ok(auto.every(s=>s.address().port===auto[0].address().port))
  servers.push(...auto)
  const call=(path,opts={},body='')=>new Promise((ok,bad)=>{
    const q=request({host:'127.0.0.1',port,path,...opts,agent:false},r=>{
      const data=[]
      r.on('data',d=>data.push(d))
      r.on('end',()=>ok({status:r.statusCode,headers:r.headers,body:Buffer.concat(data).toString()}))
    })
    q.on('error',bad);q.end(body)
  })
  for(const server of servers){
    const r=await call('/',{host:server.address().address})
    assert.equal(r.body,'welcome')
  }
  const full=await call('/test.wasm')
  assert.equal(full.headers['content-type'],'application/wasm')
  assert.equal((await call('/test.wasm',{method:'HEAD'})).body,'')
  assert.equal((await call('/test.wasm',{headers:{'if-none-match':full.headers.etag}})).status,304)
  assert.equal((await call('/test.wasm',{headers:{range:'bytes=1-3'}})).body,'bcd')
  assert.equal((await call('/test.wasm',{headers:{range:'bytes=-2'}})).body,'ef')
  assert.equal((await call('/test.wasm',{headers:{range:'bytes=6-'}})).status,416)
  assert.equal((await call('/app?q=5')).headers.location,'/app/?q=5')
  assert.equal((await call('/app/')).body,'inner')
  assert.equal((await call('/settings',{headers:{accept:'text/html'}})).body,'welcome')
  assert.equal((await call('/missing.js',{headers:{accept:'text/html'}})).status,404)
  assert.equal((await call('/api2')).status,404)
  assert.equal((await call('/',{method:'POST'})).status,405)
  assert.equal((await call('/',{headers:{host:'outside.example'}})).status,403)
  for(const path of ['/.env','/%2e%2e/private.txt','//evil.test','/bad%','/a%5cb','/a%00b','/leak']){
    assert.ok([400,403,404].includes((await call(path)).status),path)
  }
  const result=await call('/api/v2/messages?q=hi%20there',{method:'POST',headers:{connection:'x-ignore','x-ignore':'bad','x-forwarded-for':'bad'}},'hi!')
  assert.equal(result.status,201)
  assert.equal(result.headers['remove-me'],undefined)
  assert.deepEqual(JSON.parse(result.body),{url:'/base/api/v2/messages?q=hi%20there',method:'POST',body:'hi!',ip:'127.0.0.1'})
  const second=await start(['0','-b','127.0.0.1','-d',root,'--proxy','/api='+dest,'--strip-prefix','--quiet','--timeout','1'])
  servers.push(...second)
  const stripped=path=>call(path,{port:second[0].address().port})
  assert.equal(JSON.parse((await stripped('/api/items')).body).url,'/items')
  assert.equal((await stripped('/api/slow')).status,504)
  await assert.rejects(start(['-b','::','--x402-preview']),/loopback only/)
  const previous=process.cwd()
  try{
    process.chdir(base)
    await assert.rejects(start(['0','-d','out/web']),/tavi web FILE/)
    await assert.rejects(start(['0','-d','typo','--x402-preview']),/working directory/)
    for(const args of [[],['-d','out/web']]){
      const demo=await start(['0','-b','127.0.0.1','--x402-preview','--quiet',...args])
      servers.push(...demo)
      const preview=path=>call(path,{port:demo[0].address().port})
      assert.match(String((await preview('/')).body),/Preview a crawl pass/)
      assert.equal((await preview('/web/test.wasm')).status,404)
      assert.equal((await preview('/crawl?days=7')).status,402)
    }
  }finally{process.chdir(previous)}
  const {gateway}=await import('../src/x402.mjs')
  assert.throws(()=>gateway('live',{}),/X402_SITE_URL/)
  const x=await start(['0','-b','127.0.0.1','-d',root,'--proxy','/api='+dest,'--x402-preview','--quiet'])
  servers.push(...x)
  const visit=(path,headers={})=>call(path,{port:x[0].address().port,headers})
  assert.equal((await visit('/')).status,200)
  assert.equal((await visit('/api/items')).status,201)
  const bot={'user-agent':'GPTBot','x-crawl-pass':'invalid'}
  for(const path of ['/','/api/items']){
    const result=await visit(path,bot)
    assert.equal(result.status,402)
    assert.equal(result.headers['x-tavi-x402'],'preview')
    const offer=JSON.parse(Buffer.from(result.headers['payment-required'],'base64'))
    assert.equal(offer.accepts[0].amount,'1000000')
    assert.equal(offer.accepts[0].payTo,'PREVIEW_ONLY')
  }
  const week=await visit('/crawl?days=7')
  assert.equal(week.status,402)
  assert.equal(JSON.parse(week.body).accepts[0].amount,'7000000')
  assert.equal((await visit('/',{'payment-signature':'fake'})).status,400)
  console.log('PASS • offline x402 gateway, static and proxy offers, refusal of proofs')
  upstream.close()
  assert.equal((await call('/api/down')).status,502)
  console.log('PASS • HTTP static files, ranges, cache, SPA, proxy routes and failures')
}finally{
  for(const s of [...servers,upstream]){s.close();s.closeAllConnections()}
  rmSync(base,{recursive:true,force:true})
}
