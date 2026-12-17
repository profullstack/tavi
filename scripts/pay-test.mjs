// tavi login and tavi pay against stand-in CoinPay, c0mpute and payer CLIs and a local
// paywalled server. No account is contacted and no money moves.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import http from 'node:http'
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {delimiter,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {periodStart,spent} from '../src/pay.mjs'

const run=promisify(execFile),bin=resolve('tavi'),dir=mkdtempSync(join(tmpdir(),'tavi-pay-'))
const payee='0x1111111111111111111111111111111111111111',payer='0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf'
let server
try{
  // Budget periods are UTC calendar days and months.
  const now=new Date('2026-12-17T15:00:00Z')
  assert.equal(periodStart('day',now),'2026-12-17T00:00:00.000Z')
  assert.equal(periodStart('month',now),'2026-12-01T00:00:00.000Z')
  const past=[{at:'2026-11-30T23:59:59.000Z',amountUsd:4},{at:'2026-12-16T10:00:00.000Z',amountUsd:2},{at:'2026-12-17T01:00:00.000Z',amountUsd:1}]
  assert.deepEqual(['day','month','total'].map(per=>spent(past,per,now)),[1,3,7])

  const stub=join(dir,'bin'),log=join(dir,'calls.log'),passes=join(dir,'passes.json'),config=join(dir,'cfg/pay.json'),key=join(dir,'cfg/pay.key')
  mkdirSync(stub)
  const script=(name,body)=>{writeFileSync(join(stub,name),'#!/usr/bin/env node\nconst fs=require("node:fs"),env=process.env,args=process.argv.slice(2)\n'+
    'fs.appendFileSync(env.STUB_LOG,JSON.stringify(["'+name+'",...args])+"\\n")\n'+body);chmodSync(join(stub,name),0o755)}
  // Like the real CLI, coinpay reports a missing session as an error line and still exits 0.
  script('coinpay',`const file=env.STUB_DIR+'/coinpay.session'
if(args[0]==='login'){if(!env.STUB_LOGIN_FAILS)fs.writeFileSync(file,'ok')}
else if(args[0]==='logout')fs.rmSync(file,{force:true})
else if(args.join(' ')==='auth me')console.log(fs.existsSync(file)?'Merchant: Ada':'Error: Not authenticated. Run: coinpay auth login')`)
  script('c0mpute',`const file=env.STUB_DIR+'/c0mpute.session'
if(args[0]==='login')fs.writeFileSync(file,'ok')
else if(args[0]==='logout')fs.rmSync(file,{force:true})
else if(args[0]==='whoami'){if(!fs.existsSync(file)){console.error('not signed in');process.exit(1)}console.log('did:coinpay:ada')}`)
  // Stands in for @profullstack/x402-client: address, passes and pay, with a receipt like the real one.
  script('npx',`const a=args.slice(2)
const filed=()=>fs.existsSync(env.STUB_PASSES)?JSON.parse(fs.readFileSync(env.STUB_PASSES,'utf8')):{}
if(a[0]==='address'){
  const file=a[a.indexOf('--key-file')+1]
  if(!/^0x[0-9a-f]{64}\\n$/.test(fs.readFileSync(file,'utf8'))){console.error('not a private key');process.exit(2)}
  console.log('${payer}')
}else if(a[0]==='passes')console.log(JSON.stringify(filed()))
else if(a[0]==='pay'){
  if(env.STUB_FAIL){console.error('too-expensive: the offer is above --max-usd');process.exit(1)}
  fs.writeFileSync(env.STUB_PASSES,JSON.stringify({...filed(),[new URL(a[1]).origin]:{header:'x-crawl-pass',token:'tok-1',expires:new Date(Date.now()+864e5).toISOString()}}))
  console.log(env.STUB_NO_RECEIPT?'done':JSON.stringify({status:200,payTo:'${payee}',network:'eip155:8453',amountUsd:Number(env.STUB_AMOUNT||0.75)}))
}`)
  const base={...process.env,PATH:stub+delimiter+process.env.PATH,STUB_LOG:log,STUB_DIR:dir,STUB_PASSES:passes,TAVI_PAY_CONFIG:config}
  const tavi=(args,env={})=>run(bin,args,{env:{...base,...env},encoding:'utf8',timeout:30000})
  const fails=async(args,pattern,env)=>assert.rejects(tavi(args,env),e=>pattern.test(e.stderr),String(pattern))
  const calls=name=>existsSync(log)?readFileSync(log,'utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(c=>c[0]===name).map(c=>c.slice(1)):[]
  const paid=()=>calls('npx').map(c=>c.slice(2)).filter(c=>c[0]==='pay')
  const ledger=()=>JSON.parse(readFileSync(config.replace('.json','-ledger.json'),'utf8'))

  // Sign-in is handed to each service's own CLI. Tavi only asks whether a session exists.
  assert.equal((await tavi(['whoami'])).stdout,'CoinPay: signed out. Run tavi login coinpay\nc0mpute: signed out. Run tavi login c0mpute\n')
  await fails(['login','github'],/Usage: tavi login coinpay\|c0mpute/)
  await fails(['pay','login'],/CoinPay did not finish signing in/,{STUB_LOGIN_FAILS:'1'})
  await fails(['pay','setup','--budget','2'],/Sign in to CoinPay first: tavi pay login/)
  assert.ok(!existsSync(key)&&!existsSync(config),'nothing is created before sign-in')
  await tavi(['pay','login','--device'])
  await tavi(['login','c0mpute'])
  assert.deepEqual([calls('coinpay').filter(c=>c[0]==='login').at(-1),calls('c0mpute')[1]],[['login','--device'],['login']])
  assert.equal((await tavi(['whoami'])).stdout,'CoinPay: signed in\nc0mpute: signed in\n')
  assert.match((await tavi(['-m','c0mpute','whoami'])).stdout,/did:coinpay:ada/)
  await tavi(['logout','c0mpute'])
  assert.match((await tavi(['whoami'])).stdout,/CoinPay: signed in\nc0mpute: signed out/)

  // Setup creates the payer key itself and never asks for one.
  await fails(['pay','status'],/No payment settings yet\. Run tavi pay login, then tavi pay setup/)
  await fails(['pay','setup'],/Usage: tavi pay login/)
  await fails(['pay','setup','--budget','0'],/positive dollar amount/)
  await fails(['pay','setup','--budget','2','--pay-to','nope'],/0x address/)
  const made=(await tavi(['pay','setup','--budget','2','--per','day','--pay-to',payee])).stdout
  assert.match(made,new RegExp('Paying from '+payer+'\\nSend USDC on Base to that address from your CoinPay wallet\\.\\nBudget \\$2\\.00 per day, at most \\$1\\.00 per payment\\nNetworks: eip155:8453'))
  assert.deepEqual([statSync(config).mode&0o777,statSync(key).mode&0o777],[0o600,0o600])
  const secret=readFileSync(key,'utf8')
  assert.match(secret,/^0x[0-9a-f]{64}\n$/)
  assert.ok(!readFileSync(config,'utf8').includes(secret.trim().slice(2)),'the key is not copied into the settings')
  await tavi(['pay','setup','--budget','2','--per','day','--pay-to',payee])
  assert.equal(readFileSync(key,'utf8'),secret,'a second setup keeps the same payer address')
  await tavi(['pay','logout'])
  await fails(['pay','setup','--budget','9'],/Sign in to CoinPay first/)
  await tavi(['pay','login'])

  // A dry run shows the command and the room left. It pays nothing and hides the key path.
  const dry=(await tavi(['pay','https://shop.example/crawl','--dry-run'])).stdout
  assert.match(dry,/x402-client@0\.4 pay https:\/\/shop\.example\/crawl --max-usd 1 --budget-usd 1 --pay-to 0x1{40} --network eip155:8453 --key-file <saved>\n\$2\.00 of \$2\.00 left/)
  assert.equal(paid().length,0)
  await fails(['pay','https://shop.example/crawl'],/Not paid\. too-expensive/,{STUB_FAIL:'1'})
  assert.ok(!existsSync(config.replace('.json','-ledger.json')),'a failed payment is not recorded')

  // Each payment is capped by the per-payment limit and by what is left, and is recorded.
  const first=await tavi(['pay','https://shop.example/crawl'])
  assert.equal(JSON.parse(first.stdout).amountUsd,0.75)
  assert.match(first.stderr,/Paid \$0\.75 for https:\/\/shop\.example\. \$1\.25 left\./)
  await tavi(['pay','https://shop.example/crawl'])
  await tavi(['pay','https://shop.example/crawl'],{STUB_NO_RECEIPT:'1'})
  assert.deepEqual(paid().slice(1).map(c=>c[c.indexOf('--max-usd')+1]),['1','1','0.5'])
  assert.ok(paid().at(-1).includes(key))
  assert.deepEqual(ledger().map(e=>[e.amountUsd,!!e.unconfirmed]),[[0.75,false],[0.75,false],[0.5,true]])
  const before=paid().length
  await fails(['pay','https://shop.example/crawl'],/Budget used: \$2\.00 per day/)
  assert.equal(paid().length,before,'nothing is sent once the budget is used')
  assert.match((await tavi(['pay','status'])).stdout,/\$2\.00 spent, \$0\.00 left[\s\S]*\(unconfirmed\)  https:\/\/shop\.example/)
  const json=JSON.parse((await tavi(['pay','status','--json'])).stdout)
  assert.ok(json.remainingUsd===0&&json.payments.length===3&&!('keyFile' in json))

  // fetch pays once when the site asks, then reuses the pass on file without the payer client.
  let hits=0
  server=http.createServer((req,res)=>{
    if(req.url==='/bounce')return res.writeHead(302,{location:'http://127.0.0.1:1/other'}).end()
    if(req.url==='/same')return res.writeHead(302,{location:'/crawl'}).end()
    hits++
    const ok=req.headers['x-crawl-pass']==='tok-1'
    res.writeHead(ok?200:402,{'content-type':'text/plain'}).end(ok?'paid content\n':'Payment Required\n')
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  const url='http://127.0.0.1:'+server.address().port+'/crawl'
  rmSync(passes,{force:true})
  rmSync(config.replace('.json','-ledger.json'))
  await tavi(['pay','setup','--budget','5','--per','total'])
  const start=paid().length
  assert.equal((await tavi(['pay','fetch',url],{STUB_AMOUNT:'1'})).stdout,'paid content\n')
  assert.equal(paid().length,start+1)
  assert.equal((await tavi(['pay','fetch',url])).stdout,'paid content\n')
  assert.equal(paid().length,start+1,'a pass on file is reused')
  assert.deepEqual([hits,ledger().length,ledger()[0].amountUsd],[3,1,1])
  await fails(['pay','fetch',new URL('/bounce',url).href],/cross-origin/)
  assert.equal((await tavi(['pay','fetch',new URL('/same',url).href])).stdout,'paid content\n')
  await fails(['pay','http://shop.example/crawl'],/HTTPS/)
  const lock=config.replace('.json','-ledger.json.lock')
  mkdirSync(lock)
  await fails(['pay',url],/Payment locked/)
  rmSync(lock,{recursive:true})
  assert.equal(paid().length,start+1)
  await fails(['pay','fetch'],/Usage: tavi pay login/)
  assert.match((await tavi(['pay','--help'])).stdout,/tavi pay fetch URL/)
  console.log('PASS • CoinPay and c0mpute sign-in, x402 pay setup, budget across runs, recorded spending and paid fetch')
}finally{
  server?.close()
  rmSync(dir,{recursive:true,force:true})
}
