// The contact form feature against the real generated server, with a local server standing in for Resend.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFileSync,readdirSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {withServer} from './_harness.mjs'
import {modules} from '../../src/modules.mjs'
import {compile} from '../../src/compiler.mjs'

const m=modules.find(m=>m.name==='contact-form-tavi')
assert.deepEqual(compile(m.example).features,[{name:'contact-form-tavi',options:{path:'/contact',subject:'Message from the site'},items:{}}])
assert.throws(()=>compile('import { contactForm } from "contact-form-tavi"\ncontactForm({color: "red"})\nprint(1)'),/Unknown contactForm setting color/)
assert.throws(()=>compile('import { contactForm } from "contact-form-tavi"\ncontactForm({subject: 4})\nprint(1)'),/Use a string for subject/)
for(const pkg of m.feature.vendor)assert.ok(statSync('src/vendor/'+pkg+'/src/index.js').isFile()&&JSON.parse(readFileSync('src/vendor/'+pkg+'/package.json','utf8')).license==='MIT',pkg)

// The stand-in for Resend: it records every request and answers the way POST /emails does.
const mails=[],refusals=[]
const resend=createServer(async(req,res)=>{
  const chunks=[]
  for await(const chunk of req)chunks.push(chunk)
  const body=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  // A refusal the way Resend words one, for the submission that asks for it.
  if(body.text.includes('REFUSE THIS')){
    refusals.push(body)
    res.writeHead(422,{'content-type':'application/json'})
    return res.end(JSON.stringify({statusCode:422,name:'validation_error',message:'upstream detail'}))
  }
  mails.push({method:req.method,url:req.url,authorization:req.headers.authorization,body})
  res.writeHead(200,{'content-type':'application/json'})
  res.end(JSON.stringify({id:'re_test_'+mails.length}))
}).listen(0,'127.0.0.1')
await once(resend,'listening')
const resendUrl='http://127.0.0.1:'+resend.address().port

const KEY='re_test_key_0123456789',TO='owner@inbox.example',FROM='Draft club <site@mail.example>',FLOOR=1200
const program='import { contactForm } from "contact-form-tavi"\nconst text = await readText()\n'+
  'contactForm({path: "/contact", subject: "Message from the site", name: "Draft club"})\nprint("Words", text.words())\n'
const answers={name:'Ada Lovelace',email:'ada@example.com',
  message:'The analytical engine weaves algebraic patterns just as the Jacquard loom weaves flowers and leaves, and I would like to talk about it at length.'}
const tokenIn=page=>/name="fg_token" value="([^"]+)"/.exec(page)?.[1]

try{
  await withServer(program,{RESEND_API_KEY:KEY,CONTACT_TO:TO,CONTACT_FROM:FROM,CONTACT_SECRET:'',RESEND_API_URL:resendUrl,CONTACT_MIN_FILL_MS:String(FLOOR),TAVI_TRUST_PROXY:'1'},async server=>{
    // The three packages are in the target and no import by package name is left.
    assert.deepEqual(readdirSync(join(server.api,'vendor')).sort(),['.keep','contact-form','emailer','form-guard'])
    const sources=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?sources(join(dir,e.name)):e.name.endsWith('.js')?[join(dir,e.name)]:[])
    for(const file of sources(join(server.api,'vendor')))
      assert.ok(!/from\s*['"]@profullstack\//.test(readFileSync(file,'utf8').replace(/^\s*(\/\/|\*).*$/gm,'')),file)
    // Each sender is a different forwarded address, so the rate limit of one does not count for another.
    const send=(body,ip)=>server.post('/contact',body,{'x-forwarded-for':ip})
    const form=(fields,ip)=>fetch(server.url+'/contact',{method:'POST',redirect:'manual',headers:{'x-forwarded-for':ip},body:new URLSearchParams(fields)})

    // The page: the package's questions and base CSS, the guard's token and honeypot, and no recipient.
    const got=await server.get('/contact')
    assert.equal(got.status,200)
    assert.ok(got.headers.get('content-type').includes('text/html'))
    assert.equal(got.headers.get('cache-control'),'no-store')
    const page=await got.text()
    for(const part of ['<!doctype html>','Contact Draft club','<form class="cf-form" action="/contact" method="post">','Your name','How can we help?',
      'name="name"','name="email"','<textarea id="cf-message" name="message"','name="fg_token"','class="cf-hp"','name="website"','.cf-hp{position:absolute'])
      assert.ok(page.includes(part),part)
    assert.ok(!page.includes(TO)&&!page.includes(KEY))
    const token=tokenIn(page)
    assert.match(token,/^1\.[0-9a-z]+\.[\w-]+\.[\w-]+$/)
    assert.notEqual(tokenIn(await (await server.get('/contact')).text()),token)

    // Sent sooner than the fill-time floor: refused with the package's message, as JSON and as a form post.
    const hurried=await send({...answers,fg_token:token},'203.0.113.1')
    assert.equal(hurried.status,400)
    assert.deepEqual(await hurried.json(),{error:'That took too long. Please send it again.'})
    const hurriedForm=await form({...answers,fg_token:token},'203.0.113.1')
    assert.equal(hurriedForm.status,303)
    assert.equal(hurriedForm.headers.get('location'),'/contact?error=retry')
    assert.ok((await (await server.get('/contact?error=retry')).text()).includes('<p class="cf-error" role="alert">That took too long. Please send it again.</p>'))
    await sleep(FLOOR+200)

    // No token, a forged token and a filled honeypot. The package answers these like a success on purpose,
    // so a bot learns nothing, and sends no mail.
    const forged=token.slice(0,-3)+(token.endsWith('AAA')?'BBB':'AAA')
    for(const body of [{...answers},{...answers,fg_token:forged},{...answers,fg_token:'1.zzzz.nonce.signature'},{...answers,fg_token:token,website:'https://spam.example'}]){
      const reply=await send(body,'203.0.113.2')
      assert.equal(reply.status,200)
      assert.deepEqual(await reply.json(),{success:true})
    }
    assert.equal((await form({...answers},'203.0.113.2')).headers.get('location'),'/contact?sent=1')
    assert.equal(mails.length,0)

    // The answers are checked against the questions, with the package's messages.
    const blank=await send({name:'Ada Lovelace',email:'ada@example.com',fg_token:token},'203.0.113.3')
    assert.equal(blank.status,400)
    assert.deepEqual(await blank.json(),{error:'How can we help? is required'})
    assert.deepEqual(await (await send({...answers,email:'not-an-address',fg_token:token},'203.0.113.3')).json(),{error:'Email must be a valid email address'})
    const blankForm=await form({name:'',email:'ada@example.com',message:'x',fg_token:token},'203.0.113.3')
    assert.equal(blankForm.headers.get('location'),'/contact?error=invalid&field=name&reason=required')
    assert.ok((await (await server.get('/contact?error=invalid&field=name&reason=required')).text()).includes('Your name is required'))
    // A crafted link cannot put its own text on the page.
    assert.ok(!(await (await server.get('/contact?error=%3Cb%3Ehello')).text()).includes('hello'))
    assert.equal(mails.length,0)

    // A valid submission: exactly one mail, to CONTACT_TO from CONTACT_FROM, with the answers and the key.
    const sent=await send({...answers,fg_token:token,extra:'not a question'},'203.0.113.3')
    assert.equal(sent.status,200)
    const sentBody=await sent.text()
    assert.deepEqual(JSON.parse(sentBody),{success:true,messageId:'re_test_1'})
    assert.ok(!sentBody.includes(TO))
    assert.equal(mails.length,1)
    const [mail]=mails
    assert.deepEqual([mail.method,mail.url,mail.authorization],['POST','/emails','Bearer '+KEY])
    assert.deepEqual([mail.body.to,mail.body.from,mail.body.subject,mail.body.reply_to],[TO,FROM,'Message from the site','ada@example.com'])
    for(const part of ['Your name: Ada Lovelace','Email: ada@example.com',answers.message,'ip: 203.0.113.3','fill-time:'])assert.ok(mail.body.text.includes(part),part)
    assert.ok(mail.body.html.includes('Ada Lovelace')&&mail.body.html.includes(answers.message))
    assert.ok(!mail.body.text.includes('not a question'))

    // A plain form post is answered with a 303 back to the page, which then says thanks.
    const posted=await form({...answers,fg_token:token},'203.0.113.4')
    assert.equal(posted.status,303)
    assert.equal(posted.headers.get('location'),'/contact?sent=1')
    assert.ok((await (await server.get('/contact?sent=1')).text()).includes('<p class="cf-notice" role="status">Thanks, your message is on its way.'))
    assert.equal(mails.length,2)

    // The content score never stops a message. A message that looks like spam is delivered with a tag.
    assert.equal((await send({name:'Zed',email:'promo@mail.ru',message:'I would like more information http://spam.example',fg_token:token},'203.0.113.5')).status,200)
    assert.equal(mails.length,3)
    assert.match(mails[2].body.subject,/^Message from the site \[spam\? \d+\]$/)

    // Five messages an hour for one address. The sixth is refused and sends nothing.
    for(let i=0;i<5;i++)assert.equal((await send({...answers,fg_token:token},'203.0.113.6')).status,200)
    assert.equal(mails.length,8)
    const limited=await send({...answers,fg_token:token},'203.0.113.6')
    assert.equal(limited.status,429)
    assert.deepEqual(await limited.json(),{error:'Too many messages. Please try again later.'})
    assert.equal((await form({...answers,fg_token:token},'203.0.113.6')).headers.get('location'),'/contact?error=limited')
    assert.equal(mails.length,8)

    // The signing secret is a private file, and it survives a restart: the token from before still works.
    const secret=join(server.data,'contact-secret')
    assert.equal(statSync(secret).mode&0o777,0o600)
    assert.ok(readFileSync(secret,'utf8').trim().length>=32)
    await server.restart()
    assert.equal((await send({...answers,fg_token:token},'203.0.113.7')).status,200)
    assert.equal(mails.length,9)
    assert.ok(mails.every(mail=>mail.body.to===TO&&mail.body.from===FROM&&mail.authorization==='Bearer '+KEY))

    // When Resend refuses the mail the caller gets the package's sentence and nothing of what Resend said.
    const failed=await send({...answers,message:answers.message+' REFUSE THIS',fg_token:token},'203.0.113.8')
    assert.equal(failed.status,500)
    assert.deepEqual(await failed.json(),{error:'Failed to send message. Please try again later.'})
    assert.equal(refusals.length,1)
    assert.equal(mails.length,9)

    // Other methods are refused, and the program still runs.
    assert.equal((await fetch(server.url+'/contact',{method:'PUT',body:'x'})).status,405)
    assert.deepEqual((await (await server.post('/run',{input:'one two three'})).json()).outputs,[{label:'Words',value:3}])
  })

  // Without the mail variables the form still shows and POST answers 501. No data directory here, so the
  // secret lasts for the process. With accounts on, a signed-in caller's address is filled in.
  const withAuth='import { contactForm } from "contact-form-tavi"\nimport { auth } from "auth-system-tavi"\ncontactForm()\nauth()\nprint("A", 1)\n'
  await withServer(withAuth,{RESEND_API_KEY:KEY,CONTACT_TO:'',CONTACT_FROM:'',CONTACT_SECRET:'',CONTACT_MIN_FILL_MS:'',RESEND_API_URL:resendUrl,TAVI_DATA_DIR:'',AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''},async server=>{
    const page=await (await server.get('/contact')).text()
    assert.ok(page.includes('name="fg_token"')&&page.includes('How can we help?')&&page.includes('This form cannot send messages yet.'))
    assert.ok(!/name="email"[^>]*value="[^"]/.test(page))
    const refused=await server.post('/contact',{...answers,fg_token:tokenIn(page)})
    assert.equal(refused.status,501)
    const {error}=await refused.json()
    assert.equal(error.message,'This form cannot send messages yet. The server needs CONTACT_TO, CONTACT_FROM.')
    assert.equal((await fetch(server.url+'/contact',{method:'POST',body:new URLSearchParams(answers)})).status,501)
    const account=await (await server.post('/auth/register',{email:'grace@example.com',password:'Correct-Horse-9'})).json()
    const signedIn=await (await server.get('/contact',{authorization:'Bearer '+account.tokens.accessToken})).text()
    assert.match(signedIn,/<input type="email" id="cf-email" name="email"[^>]* value="grace@example\.com">/)
    assert.ok(!/name="email"[^>]*value="[^"]/.test(await (await server.get('/contact',{authorization:'Bearer nonsense'})).text()))
  })
  assert.equal(mails.length,9)
}finally{
  resend.close()
  resend.closeAllConnections()
}
console.log('PASS • contact form: page with questions and token, one mail per valid submission through a stand-in for Resend, token, honeypot, fill-time, validation and rate-limit refusals, 501 without mail variables, private secret file, prefill for signed-in callers')
