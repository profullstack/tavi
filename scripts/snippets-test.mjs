import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createSnippets,MAX} from '../src/snippets.mjs'
const db=new DatabaseSync(':memory:')
let clock=1e12
const snippets=createSnippets(db,{origin:'https://tavi.test',perMinute:4,perDay:6,maxBytes:60000,now:()=>clock})
const server=createServer((req,res)=>snippets.handle(req.url,req,res,(code,body='',mime='text/plain')=>{res.writeHead(code,{'Content-Type':mime});res.end(body)}))
server.listen(0,'127.0.0.1')
await once(server,'listening')
const site='http://127.0.0.1:'+server.address().port
const post=(body,headers={})=>fetch(site+'/api/snippets',{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':'1.1.1.1',...headers},body:typeof body==='string'?body:JSON.stringify(body)})
try{
  const source='print("é <script>", 1)\n'
  const reply=await post({source,input:'hi'})
  assert.equal(reply.status,201)
  const made=await reply.json()
  assert.match(made.id,/^[A-Za-z0-9]{12}$/)
  assert.equal(made.url,'https://tavi.test/playground?s='+made.id)
  const item='/api/snippets/'+made.id
  const got=await fetch(site+item)
  const data=await got.json()
  assert.equal(data.source,source)
  assert.equal(data.input,'hi')
  assert.ok(!('key' in data))
  assert.match(got.headers.get('x-robots-tag'),/noindex/)
  const raw=await fetch(site+item+'/raw')
  assert.match(raw.headers.get('content-type'),/^text\/plain/)
  assert.equal(await raw.text(),source)
  // Only a digest of the key is kept, and only the key deletes.
  assert.ok(!Buffer.from(db.prepare('SELECT key FROM snippets').get().key).toString('latin1').includes(made.key))
  assert.equal((await fetch(site+item,{method:'DELETE'})).status,403)
  assert.equal((await fetch(site+item,{method:'DELETE',headers:{authorization:'Bearer nope'}})).status,403)
  assert.equal((await fetch(site+item,{method:'DELETE',headers:{authorization:'Bearer '+made.key}})).status,200)
  assert.equal((await fetch(site+item)).status,404)
  for(const path of ['/api/snippets/short','/api/snippets/'+'a'.repeat(12)+'/x',"/api/snippets/a'%20OR%201=1"])assert.equal((await fetch(site+path)).status,404)
  assert.equal((await fetch(site+'/api/snippets')).status,405)
  assert.equal((await post('{')).status,400)
  assert.equal((await post({source:'  '})).status,422)
  assert.equal((await post({source:5})).status,422)
  assert.equal((await post({source:'x'.repeat(MAX+1)})).status,413)
  assert.equal((await post({source:'x'},{'sec-fetch-site':'cross-site'})).status,403)
  assert.equal((await post({source:'x'},{'content-type':'text/plain'})).status,415)
  // Three more from this address this minute, then no more. The caller cannot name another address.
  for(let i=0;i<3;i++)assert.equal((await post({source:'x'})).status,201)
  assert.equal((await post({source:'x'},{'x-forwarded-for':'9.9.9.9, 1.1.1.1'})).status,429)
  assert.equal((await post({source:'x'},{'x-forwarded-for':'2.2.2.2'})).status,201)
  clock+=61000
  assert.equal((await post({source:'x'})).status,201)
  assert.equal((await post({source:'x'})).status,429)
  // Full, then free again after a year without visits.
  clock+=25*3600*1000
  for(const ip of ['3','4','5'])await post({source:'x'.repeat(MAX)},{'x-forwarded-for':ip})
  assert.equal((await post({source:'x'.repeat(MAX)},{'x-forwarded-for':'6'})).status,507)
  clock+=366*24*3600*1000
  assert.equal((await post({source:'x'.repeat(MAX)},{'x-forwarded-for':'7'})).status,201)
  const run=(...args)=>promisify(execFile)('./tavi',['share',...args],{env:{...process.env,TAVI_SHARE_ORIGIN:site,TAVI_NO_AUTO_UPGRADE:'1'}})
  const cli=await run('examples/form.tavi')
  assert.match(cli.stdout,/^https:\/\/tavi\.test\/playground\?s=[A-Za-z0-9]{12}\n$/)
  const [,id,key]=cli.stderr.match(/--delete (\S+) (\S+)/)
  assert.match((await run('--delete',id,key)).stdout,/Deleted/)
  console.log('PASS • snippets: share, open, raw, delete key, limits, expiry, tavi share')
}finally{server.close();server.closeAllConnections()}
