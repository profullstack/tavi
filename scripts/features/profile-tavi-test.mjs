// The profile feature: @profullstack/profile and @profullstack/openprofile behind the auth feature.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import {compile} from '../../src/compiler.mjs'
import {modules} from '../../src/modules.mjs'
import {withServer} from './_harness.mjs'

const example=modules.find(m=>m.name==='profile-tavi').example
assert.deepEqual(compile(example).features.map(f=>f.name),['auth-system-tavi','profile-tavi'])
assert.deepEqual(compile(example).features[1].options,{required:'email firstName'})
assert.throws(()=>compile('import { profile } from "profile-tavi"\nprofile({required: 3})\nprint("A", 1)'),/Use a string for required/)
assert.throws(()=>compile('import { profile } from "profile-tavi"\nprofile({color: "red"})\nprint("A", 1)'),/Unknown profile setting color/)
assert.throws(()=>compile('import { profile } from "profile-tavi"\nprofile({}, {a: 1})\nprint("A", 1)'),/one argument/)

const admin='owner-token-for-the-profile-test'
const env={TAVI_ADMIN_TOKEN:admin,AUTH_SECRET:'',AUTH_MAIL_WEBHOOK:''}
const head=token=>({authorization:'Bearer '+token})
const program='import { auth } from "auth-system-tavi"\nimport { profile } from "profile-tavi"\nconst text = await readText()\nauth()\n'+
  'profile({required: "email firstName companyDomain"})\nprint("Words", text.words())\n'

await withServer(program,env,async server=>{
  // Both packages are copied in, and no import by package name is left for Node to resolve.
  assert.deepEqual(readdirSync(join(server.api,'vendor')).sort(),['.keep','auth-system','bcryptjs','jsonwebtoken','openprofile','profile','uuid'])
  const sources=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?sources(join(dir,e.name)):e.name.endsWith('.js')?[join(dir,e.name)]:[])
  for(const file of sources(join(server.api,'vendor')))
    assert.ok(!/from\s*['"]@profullstack\//.test(readFileSync(file,'utf8').replace(/^\s*(\/\/|\*).*$/gm,'')),file)
  const put=(path,body,headers={})=>fetch(server.url+path,{method:'PUT',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)})
  const signUp=async email=>{
    assert.equal((await server.post('/auth/register',{email,password:'Correct-Horse-9'})).status,201)
    return (await (await server.post('/auth/login',{email,password:'Correct-Horse-9'})).json()).tokens.accessToken
  }
  const mine=async token=>(await server.get('/profile',head(token))).json()

  // Signed out: the profile routes answer 401, and the program still runs.
  assert.equal((await server.get('/profile')).status,401)
  assert.equal((await put('/profile',{firstName:'Nobody'})).status,401)
  assert.equal((await server.post('/profile/import',{markdown:'# Nobody'})).status,401)
  assert.equal((await server.get('/profile',head('not-a-token'))).status,401)
  assert.equal((await server.post('/run',{input:'a b'})).status,200)

  const ada=await signUp('Ada@Gmail.com'),bob=await signUp('Bob@Acme.example')

  // A new account has an empty profile with the account's address, and the required fields are missing.
  const empty=await mine(ada)
  assert.deepEqual(empty.missing,['first_name','company_domain'])
  assert.equal(empty.profile.email,'ada@gmail.com')
  assert.deepEqual([empty.profile.first_name,empty.profile.last_name,empty.profile.company_domain,empty.profile.job_title,empty.profile.linkedin_url],[null,null,null,null,null])

  // The program is closed to that account until the fields are filled.
  const closed=await server.post('/run',{input:'one two'},head(ada))
  assert.equal(closed.status,428)
  const why=await closed.json()
  assert.deepEqual(why.missing,['first_name','company_domain'])
  assert.match(why.error.message,/Missing: first_name and company_domain\. Send the profile with PUT \/profile\./)

  // The package's message for each field that is wrong. Nothing is saved.
  const wrong=await put('/profile',{firstName:'https://spam.example',company:'not a domain',linkedin:'https://example.com/in/ada',jobTitle:'x'.repeat(121),email:'nope'},head(ada))
  assert.equal(wrong.status,400)
  const said=await wrong.json()
  assert.equal(said.error.message,'Some fields need fixing.')
  assert.deepEqual(Object.keys(said.errors).sort(),['company_domain','email','first_name','job_title','linkedin_url'])
  assert.equal(said.errors.first_name,'First name cannot be a link or an email.')
  assert.equal(said.errors.job_title,'Job title is too long.')
  const short=await put('/profile',{lastName:'Lovelace'},head(ada))
  assert.equal(short.status,400)
  assert.deepEqual((await short.json()).errors,{first_name:'First name is required.',company_domain:'Company website is required.'})
  assert.deepEqual((await mine(ada)).missing,['first_name','company_domain'])
  assert.equal((await fetch(server.url+'/profile',{method:'PUT',headers:{'content-type':'application/json',...head(ada)},body:'{'})).status,400)
  assert.equal((await put('/profile',[1],head(ada))).status,400)

  // Loosely written values are stored in the package's canonical form.
  const saved=await put('/profile',{firstName:'  Ada ',lastName:'Lovelace',company:'https://www.Analytical.Example/about?x=1',jobTitle:' VP   Engineering ',linkedin:'uk.linkedin.com/in/Ada-Lovelace/?utm_source=x'},head(ada))
  assert.equal(saved.status,200)
  const kept=await saved.json()
  assert.deepEqual(kept.missing,[])
  assert.deepEqual([kept.profile.email,kept.profile.first_name,kept.profile.last_name,kept.profile.company_domain,kept.profile.job_title,kept.profile.linkedin_url],
    ['ada@gmail.com','Ada','Lovelace','analytical.example','VP Engineering','https://www.linkedin.com/in/ada-lovelace'])
  assert.deepEqual((await mine(ada)).profile,kept.profile)

  // With the fields filled the program runs.
  const ran=await server.post('/run',{input:'one two'},head(ada))
  assert.equal(ran.status,200)
  assert.deepEqual((await ran.json()).outputs,[{label:'Words',value:2}])

  // POST writes like PUT. The email is an ordinary contact field: it changes here and the sign-in address does not.
  const again=await server.post('/profile',{first_name:'Ada',company_domain:'analytical.example',email:'Ada.Work@Analytical.Example'},head(ada))
  assert.equal(again.status,200)
  const replaced=(await again.json()).profile
  assert.deepEqual([replaced.email,replaced.last_name,replaced.job_title],['ada.work@analytical.example',null,null])
  assert.equal((await (await server.get('/auth/me',head(ada))).json()).user.email,'Ada@Gmail.com')

  // The other account sees its own empty profile, not the first one.
  const other=await mine(bob)
  assert.equal(other.profile.email,'bob@acme.example')
  assert.equal(other.profile.first_name,null)
  assert.deepEqual(other.missing,['first_name','company_domain'])
  assert.equal((await server.post('/run',{input:'x'},head(bob))).status,428)

  // An OpenProfile.md the caller pastes fills the blank fields. The account's address stays.
  const markdown='# Bob Builder\n\n- **Kind**: person\n- **Email**: elsewhere@other.example\n- **Web**: https://www.Builder.example/about\n- **Title**: Site Manager\n\nBuilds things.\n\n'+
    '## Accounts\n\n- [LinkedIn](https://uk.linkedin.com/in/Bob-Builder?trk=x)\n- https://github.com/bob\n'
  assert.equal((await server.post('/profile/import',{},head(bob))).status,400)
  assert.equal((await server.post('/profile/import',{url:'https://example.com/.well-known/openprofile.md'},head(bob))).status,400)
  assert.equal((await server.post('/profile/import',{markdown:'Nothing to read here.'},head(bob))).status,422)
  const imported=await server.post('/profile/import',{markdown},head(bob))
  assert.equal(imported.status,200)
  const filled=await imported.json()
  assert.deepEqual([filled.profile.email,filled.profile.first_name,filled.profile.last_name,filled.profile.company_domain,filled.profile.job_title,filled.profile.linkedin_url],
    ['bob@acme.example','Bob','Builder','builder.example','Site Manager','https://www.linkedin.com/in/bob-builder'])
  assert.deepEqual(filled.filled,['first_name','last_name','company_domain','job_title','linkedin_url'])
  assert.deepEqual(filled.missing,[])
  // A second document replaces nothing that is already there.
  const second=await (await server.post('/profile/import',{markdown:'# Robert Other\n\n- **Title**: Director\n'},head(bob))).json()
  assert.deepEqual(second.filled,[])
  assert.deepEqual([second.profile.first_name,second.profile.job_title],['Bob','Site Manager'])
  assert.equal((await server.post('/run',{input:'x y z'},head(bob))).status,200)
  assert.equal((await mine(ada)).profile.first_name,'Ada')

  // The form page: the package's fields and script, empty without a token and filled with one.
  const page=await server.get('/profile/form')
  assert.equal(page.status,200)
  assert.match(page.headers.get('content-type'),/text\/html/)
  assert.match(page.headers.get('content-security-policy'),/script-src 'nonce-/)
  const html=await page.text()
  for(const name of ['email','first_name','last_name','company_domain','job_title','linkedin_url'])assert.ok(html.includes('name="'+name+'"'),name)
  assert.ok(html.includes('<fieldset class="pfs-profile">')&&html.includes("document.querySelectorAll('input[name=\"email\"]')"))
  assert.ok(!html.includes('value="')&&!html.includes('data-pfs-openprofile-import data-endpoint'))
  const prefilled=await (await server.get('/profile/form',head(bob))).text()
  assert.ok(prefilled.includes('value="Bob"')&&prefilled.includes('value="builder.example"')&&!prefilled.includes(bob))

  // The owner's export. Accounts and strangers get 403.
  for(const path of ['/profile/all.csv','/profile/all']){
    assert.equal((await server.get(path)).status,403,path)
    assert.equal((await server.get(path,head(ada))).status,403,path)
  }
  const csv=await server.get('/profile/all.csv',head(admin))
  assert.equal(csv.status,200)
  assert.match(csv.headers.get('content-type'),/^text\/csv/)
  const lines=(await csv.text()).trimEnd().split('\n')
  assert.equal(lines[0],'email,first_name,last_name,company_domain,job_title,linkedin_url')
  assert.deepEqual(lines.slice(1).sort(),['ada.work@analytical.example,Ada,,analytical.example,,','bob@acme.example,Bob,Builder,builder.example,Site Manager,https://www.linkedin.com/in/bob-builder'])
  const all=await (await server.get('/profile/all',head(admin))).json()
  assert.deepEqual(all.profiles.map(p=>p.first_name).sort(),['Ada','Bob'])
  assert.equal(all.next,null)
  assert.equal((await (await server.get('/profile/all?limit=1',head(admin))).json()).profiles.length,1)

  assert.equal((await server.get('/profile/nothing',head(ada))).status,404)
  assert.equal((await fetch(server.url+'/profile',{method:'DELETE',headers:head(ada)})).status,404)

  // Profiles are on disk: a restart keeps them.
  assert.ok(existsSync(join(server.data,'profile.sqlite')))
  await server.restart()
  assert.equal((await mine(bob)).profile.linkedin_url,'https://www.linkedin.com/in/bob-builder')
  assert.equal((await server.post('/run',{input:'x'},head(bob))).status,200)
})

// Without the auth feature every profile route says what to add, and the program is left alone.
await withServer('import { profile } from "profile-tavi"\nconst text = await readText()\nprofile({path: "/me", required: "firstName"})\nprint("Words", text.words())\n',env,async server=>{
  for(const path of ['/me','/me/form','/me/all','/me/all.csv','/me/nothing']){
    const reply=await server.get(path,head(admin))
    assert.equal(reply.status,501,path)
    assert.match((await reply.json()).error.message,/Add auth\(\) from "auth-system-tavi"/)
  }
  assert.equal((await server.post('/me',{firstName:'Ada'})).status,501)
  assert.equal((await server.post('/me/import',{markdown:'# Ada'})).status,501)
  assert.equal((await server.get('/profile')).status,404)
  assert.equal((await server.post('/run',{input:'a b c'})).status,200)

  // A setting the compiler cannot judge stops the server at start with a sentence.
  const file=join(server.api,'app.json'),original=readFileSync(file,'utf8')
  const startWith=async options=>{
    const config=JSON.parse(original)
    config.features.find(f=>f.name==='profile-tavi').options=options
    writeFileSync(file,JSON.stringify(config))
    const child=spawn(process.execPath,['server.mjs'],{cwd:server.api,env:{...process.env,PORT:'0',TAVI_DATA_DIR:'',...env},stdio:['ignore','ignore','pipe']})
    let text=''
    child.stderr.on('data',chunk=>text+=chunk)
    const timer=setTimeout(()=>child.kill(),10000)
    const [code]=await once(child,'exit')
    clearTimeout(timer)
    return {code,text}
  }
  try{
    for(const [options,message] of [
      [{path:'profile'},/The profile setting path must look like "\/profile"/],
      [{path:'/run'},/The profile setting path cannot be \/run/],
      [{required:'email nickname'},/The profile setting required names the unknown field nickname\. Use email, first_name, last_name, company_domain, job_title, linkedin_url\./]]){
      const {code,text}=await startWith(options)
      assert.ok(code!==0&&code!==null,JSON.stringify(options))
      assert.match(text,message)
    }
  }finally{
    writeFileSync(file,original)
  }
})
console.log('PASS • profile feature: empty profile and missing fields, 428 on a run until filled, normalised and refused fields, OpenProfile import, separate accounts, form page, owner CSV and JSON, 501 without auth, start failures, restart')
