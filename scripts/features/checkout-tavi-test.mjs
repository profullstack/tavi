// The checkout feature against the real generated server, with a local server standing in for CoinPay.
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {writeFileSync,existsSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {once} from 'node:events'
import {modules} from '../../src/modules.mjs'
import {compile} from '../../src/compiler.mjs'
import {withServer} from './_harness.mjs'

const m=modules.find(m=>m.name==='checkout-tavi')
assert.deepEqual(compile(m.example).features,[{name:'checkout-tavi',options:{path:'/checkout',name:'Draft club'},items:{Starter:900,Pro:2900}}])
assert.ok(existsSync('src/vendor/checkout/src/index.js')&&existsSync('src/vendor/checkout/LICENSE'))
for(const [source,message] of [['checkout({color: "red"}, {Pro: 1})',/Unknown checkout setting color/],['checkout({path: 5}, {Pro: 1})',/Use a string for path/],['checkout({}, {Pro: "cheap"})',/Use a number for Pro/]])
  assert.throws(()=>compile('import { checkout } from "checkout-tavi"\n'+source+'\nprint("A", 1)'),message)

// The stand-in for CoinPay: it records every session it is asked to open and answers the way CoinPay does.
const sessions=[]
let failing=false
const coinpay=createServer(async(req,res)=>{
  let body=''
  for await(const chunk of req)body+=chunk
  sessions.push({method:req.method,path:req.url,authorization:req.headers.authorization,body:JSON.parse(body||'{}')})
  if(failing){
    res.writeHead(500,{'content-type':'application/json'})
    return res.end(JSON.stringify({error:'stand-in-internal-detail'}))
  }
  res.writeHead(200,{'content-type':'application/json'})
  res.end(JSON.stringify({id:'cs_'+sessions.length,url:coinpayUrl+'/pay/cs_'+sessions.length}))
})
coinpay.listen(0,'127.0.0.1')
await once(coinpay,'listening')
const coinpayUrl='http://127.0.0.1:'+coinpay.address().port
const KEY='cp_test_'+'k'.repeat(24)
const program=statement=>'import { checkout } from "checkout-tavi"\n'+statement+'\nprint("A", 1)\n'
const club=program('checkout({path: "/checkout", name: "Draft club"}, {Starter: 900, Pro: 2900})')
const form=(server,fields,headers={})=>fetch(server.url+'/checkout',{method:'POST',redirect:'manual',headers,body:new URLSearchParams(fields)})
const asJson={accept:'application/json'}

try{
  await withServer(club,{COINPAY_API_KEY:KEY,COINPAY_BASE_URL:coinpayUrl,TAVI_PUBLIC_URL:''},async server=>{
    assert.deepEqual(readdirSync(join(server.api,'vendor')).sort(),['.keep','checkout'])
    // The page lists every plan with its price, and the first plan is selected.
    const reply=await server.get('/checkout')
    assert.equal(reply.status,200)
    assert.match(reply.headers.get('content-type'),/text\/html/)
    const html=await reply.text()
    for(const piece of ['Draft club','Starter','USD 9.00','Pro','USD 29.00','<form class="pfc-main" method="post" action="/checkout">','name="email"'])assert.ok(html.includes(piece),piece)
    assert.match(html,/value="starter" checked/)
    assert.doesNotMatch(html,/value="pro" checked/)
    assert.match(html,/data-pfc-total>USD 9\.00</)
    // A link preselects the plan and fills the email. A stale link still opens a working page.
    const linked=await (await server.get('/checkout?plan=pro&email=ada%40example.com')).text()
    assert.match(linked,/value="pro" checked/)
    assert.doesNotMatch(linked,/value="starter" checked/)
    assert.match(linked,/data-pfc-total>USD 29\.00</)
    assert.ok(linked.includes('value="ada@example.com"'))
    assert.match(await (await server.get('/checkout?plan=gone')).text(),/value="starter" checked/)
    // The stylesheet and the page script come out of the vendored package.
    for(const [path,type,piece] of [['/checkout/checkout.css','text/css','.pfc-option'],['/checkout/browser.js','javascript',"from './core.js'"],['/checkout/core.js','javascript','export function quote']]){
      const asset=await server.get(path)
      assert.equal(asset.status,200,path)
      assert.ok(asset.headers.get('content-type').includes(type),path)
      assert.ok((await asset.text()).includes(piece),path)
    }
    const listing=await server.get('/checkout/plans.json')
    assert.equal(listing.status,200)
    assert.deepEqual(await listing.json(),{name:'Draft club',currency:'USD',path:'/checkout',plans:[
      {id:'starter',name:'Starter',cents:900,price:'USD 9.00',link:'/checkout?plan=starter'},
      {id:'pro',name:'Pro',cents:2900,price:'USD 29.00',link:'/checkout?plan=pro'}]})

    // Paying: the server's price is charged whatever amount the form claims, and the buyer is sent on with 303.
    const paid=await form(server,{option:'pro',email:'buyer@example.com',amount:'1',price:'1',totalCents:'1',checkout_total_cents:'1',account_id:'someone-else'})
    assert.equal(paid.status,303)
    assert.equal(paid.headers.get('location'),coinpayUrl+'/pay/cs_1')
    assert.equal(sessions.length,1)
    assert.equal(sessions[0].method+' '+sessions[0].path,'POST /api/checkout/sessions')
    assert.equal(sessions[0].authorization,'Bearer '+KEY)
    assert.equal(sessions[0].body.amount,29)
    assert.equal(sessions[0].body.currency,'USD')
    assert.equal(sessions[0].body.customer_email,'buyer@example.com')
    // A guest is known by the email. No account id is made up for them.
    assert.equal(sessions[0].body.account_id,'buyer@example.com')
    assert.deepEqual(sessions[0].body.metadata,{checkout_option:'pro',checkout_kind:'once',checkout_months:'0',checkout_quantity:'1',checkout_total_cents:'2900',checkout_subtotal_cents:'2900'})
    assert.equal(sessions[0].body.success_url,undefined)
    // The key goes to CoinPay and nowhere else.
    assert.ok(![html,linked,JSON.stringify([...paid.headers]),await paid.text()].some(text=>text.includes(KEY)))
    // A client that asks for JSON gets the payment address instead of a redirect.
    const asked=await form(server,{plan:'starter',email:'buyer@example.com'},asJson)
    assert.equal(asked.status,200)
    assert.deepEqual(await asked.json(),{ok:true,url:coinpayUrl+'/pay/cs_2'})
    assert.equal(sessions[1].body.amount,9)

    // Refusals open no session.
    const unknown=await form(server,{option:'enterprise',email:'buyer@example.com'},asJson)
    assert.equal(unknown.status,400)
    assert.equal((await unknown.json()).error,'invalid_option')
    const back=await form(server,{option:'enterprise',email:'buyer@example.com'})
    assert.equal(back.status,303)
    assert.match(back.headers.get('location'),/^\/checkout\?.*error=invalid_option/)
    assert.ok((await (await server.get('/checkout?error=invalid_option')).text()).includes('Pick one of the listed options.'))
    assert.equal((await form(server,{option:'pro'},asJson)).status,400)
    assert.equal((await form(server,{option:'pro',email:'buyer@example.com'},{...asJson,origin:'https://elsewhere.example'})).status,403)
    assert.equal((await server.get('/checkout/nothing')).status,404)
    assert.equal((await fetch(server.url+'/checkout',{method:'PUT',body:'x'})).status,405)
    assert.equal(sessions.length,2)
    // When CoinPay fails the buyer gets the package's sentence, not what CoinPay said.
    failing=true
    const down=await form(server,{option:'pro',email:'buyer@example.com'},asJson)
    failing=false
    assert.equal(down.status,502)
    const sorry=await down.text()
    assert.match(sorry,/Nothing was charged/)
    assert.ok(!sorry.includes('stand-in-internal-detail')&&!sorry.includes(KEY))
    assert.equal(sessions.length,3)

    // A price that is zero or not whole, and a statement with no plans, stop the server at start with a sentence.
    const app=join(server.api,'../..')
    for(const [statement,message] of [
      ['checkout({}, {Free: 0})',/The price of Free must be a whole number of cents/],
      ['checkout({}, {Half: 4.5})',/The price of Half must be a whole number of cents/],
      ['checkout({name: "Empty"})',/List at least one plan/],
      ['checkout({path: "checkout"}, {Pro: 2900})',/Use a path such as/]]){
      writeFileSync(join(app,'packages/shared/main.tavi'),program(statement))
      execFileSync(resolve('tavi'),['sync'],{cwd:app,stdio:'pipe'})
      const child=spawn(process.execPath,['server.mjs'],{cwd:server.api,env:{...process.env,PORT:'0',COINPAY_API_KEY:KEY,COINPAY_BASE_URL:coinpayUrl},stdio:['ignore','pipe','pipe']})
      let out='',err=''
      child.stdout.on('data',chunk=>{out+=chunk;child.kill()})
      child.stderr.on('data',chunk=>err+=chunk)
      const [code]=await once(child,'exit')
      assert.equal(out,'',statement+' started a server')
      assert.notEqual(code,0,statement)
      assert.match(err,message,statement)
      assert.ok(!err.includes(KEY))
    }
  })

  // Without the key the page still shows, and paying is refused before anything is sent.
  await withServer(club,{COINPAY_API_KEY:'',COINPAY_BASE_URL:coinpayUrl,TAVI_PUBLIC_URL:''},async server=>{
    assert.equal((await server.get('/checkout?plan=pro')).status,200)
    assert.equal((await server.get('/checkout/plans.json')).status,200)
    const refused=await form(server,{option:'pro',email:'buyer@example.com'})
    assert.equal(refused.status,501)
    assert.match((await refused.json()).error.message,/COINPAY_API_KEY/)
    assert.equal(sessions.length,3)
  })

  // With accounts in the program, a signed-in buyer's order carries the account id, and the email is the account's.
  const members='import { auth } from "auth-system-tavi"\nimport { checkout } from "checkout-tavi"\nauth()\ncheckout({name: "Draft club", currency: "EUR"}, {"Pro yearly": 19900})\nprint("A", 1)\n'
  await withServer(members,{COINPAY_API_KEY:KEY,COINPAY_BASE_URL:coinpayUrl,TAVI_PUBLIC_URL:'https://club.example',AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''},async server=>{
    const made=await (await server.post('/auth/register',{email:'ada@example.com',password:'Correct-Horse-9'})).json()
    const {tokens}=await (await server.post('/auth/login',{email:'ada@example.com',password:'Correct-Horse-9'})).json()
    const signed={authorization:'Bearer '+tokens.accessToken}
    const mine=await (await server.get('/checkout?email=mallory%40example.com',signed)).text()
    assert.ok(mine.includes('Buying as <strong>ada@example.com</strong>'))
    assert.ok(!mine.includes('mallory')&&!mine.includes('name="email"'))
    assert.ok(mine.includes('EUR 199.00'))
    const order=await form(server,{option:'pro-yearly',email:'mallory@example.com',account_id:'mallory'},signed)
    assert.equal(order.status,303)
    const sent=sessions.at(-1).body
    assert.equal(sessions.length,4)
    assert.equal(sent.account_id,made.user.id)
    assert.equal(sent.metadata.account_id,made.user.id)
    assert.equal(sent.customer_email,'ada@example.com')
    assert.equal(sent.amount,199)
    assert.equal(sent.currency,'EUR')
    assert.equal(sent.metadata.checkout_total_cents,'19900')
    // With a public address the buyer is sent back to the page, which says the order is not confirmed yet.
    assert.equal(sent.success_url,'https://club.example/checkout?paid=1')
    assert.equal(sent.cancel_url,'https://club.example/checkout')
    assert.ok((await (await server.get('/checkout?paid=1')).text()).includes('The seller confirms your order once the payment is verified.'))
    // A visitor who is not signed in buys as a guest, with no account id in the metadata.
    const guest=await form(server,{option:'pro-yearly',email:'guest@example.com'})
    assert.equal(guest.status,303)
    assert.equal(sessions.at(-1).body.metadata.account_id,undefined)
    assert.equal(sessions.at(-1).body.customer_email,'guest@example.com')
  })
}finally{
  coinpay.close()
  coinpay.closeAllConnections()
}
console.log('PASS • checkout: page with every plan and price, plan preselected from the link, plans.json, server-side price sent to a CoinPay stand-in with 303, refusals, 501 without the key, start failures for bad prices, account id on signed-in orders')
