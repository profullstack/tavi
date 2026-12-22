// The profile feature: @profullstack/profile, one six-field profile per account, with
// @profullstack/openprofile reading a pasted OpenProfile.md. tavi sync rewrites this file.
// It needs the auth feature in the same program: the profile belongs to the signed-in account.
// Profiles live in TAVI_DATA_DIR/profile.sqlite when that directory is set, otherwise in memory.
import {randomBytes} from 'node:crypto'
import {json,refuse,body,database} from './_shared.mjs'
import {COLUMNS,createProfileStore,validateProfile,readProfileInput,missingFields,renderProfileFields,PROFILE_ENHANCE_SCRIPT,toCsv} from '../vendor/profile/src/index.js'
// The package does not export its OpenProfile reader from the entry, so it is imported from its file.
// Only the parser is used. The URL fetch in the same file is never called.
import {contactFromOpenProfile} from '../vendor/profile/src/openprofile-import.js'

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const list=names=>names.length>1?names.slice(0,-1).join(', ')+' and '+names.at(-1):names[0]

// The field names of the required setting, in the package's column names. The package's own aliases
// (firstName, company, linkedin and so on) are accepted, because readProfileInput knows them.
function requiredFields(setting){
  if(setting===undefined)return ['email']
  const fields=[]
  for(const name of setting.split(/\s+/).filter(Boolean)){
    const [column]=Object.keys(readProfileInput({[name]:''}))
    if(!column)throw Error('The profile setting required names the unknown field '+name+'. Use '+COLUMNS.join(', ')+'.')
    if(!fields.includes(column))fields.push(column)
  }
  return fields
}

// The page behind GET {path}/form. The script and style carry a nonce, so the page allows no other code.
function formPage({title,base,fields,nonce}){
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Profile: ${escape(title)}</title>
<style nonce="${nonce}">
body{font:1rem/1.5 system-ui,sans-serif;max-width:32rem;margin:2rem auto;padding:0 1rem}
fieldset{border:0;padding:0;margin:0;display:grid;gap:.75rem}
label{display:block;font-weight:600}
input{font:inherit;width:100%;box-sizing:border-box;padding:.5rem}
button{font:inherit;padding:.5rem 1rem;margin-top:1rem}
.pfs-profile__optional{font-weight:400}
.pfs-profile__error,[data-status][data-bad]{color:#b00020}
</style>
</head>
<body>
<h1>Profile</h1>
<form data-profile-form>
<p><label for="profile-token">Access token</label>
<input id="profile-token" type="password" autocomplete="off" data-token required></p>
${fields}
<button>Save</button>
<p data-status role="status" aria-live="polite"></p>
</form>
<script nonce="${nonce}">${PROFILE_ENHANCE_SCRIPT}</script>
<script nonce="${nonce}">(()=>{const form=document.querySelector('[data-profile-form]'),status=form.querySelector('[data-status]');
form.addEventListener('submit',async event=>{event.preventDefault();const data={};
form.querySelectorAll('fieldset input[name]').forEach(input=>{data[input.name]=input.value});
form.querySelectorAll('.pfs-profile__error').forEach(note=>note.remove());status.removeAttribute('data-bad');status.textContent='Saving.';
try{const reply=await fetch(${JSON.stringify(base)},{method:'PUT',headers:{'content-type':'application/json',authorization:'Bearer '+form.querySelector('[data-token]').value.trim()},body:JSON.stringify(data)});
const answer=await reply.json();if(reply.ok){status.textContent='Saved.';
Object.entries(answer.profile).forEach(([name,value])=>{const input=form.querySelector('fieldset input[name="'+name+'"]');if(input)input.value=value??''});return}
status.setAttribute('data-bad','');status.textContent=answer.error?answer.error.message:'The profile was not saved.';
Object.entries(answer.errors||{}).forEach(([name,message])=>{const row=form.querySelector('[data-field="'+name+'"]');if(!row)return;
const note=document.createElement('p');note.className='pfs-profile__error';note.setAttribute('role','alert');note.textContent=message;row.append(note)});
}catch{status.setAttribute('data-bad','');status.textContent='The server did not answer.'}});})();</script>
</body>
</html>
`
}

export default async function profile({options},config,env=process.env,shared={}){
  const base=options.path??'/profile'
  if(!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(base)||base.endsWith('/'))throw Error('The profile setting path must look like "/profile": a slash, then lowercase letters, digits, hyphens or slashes.')
  if(['/run','/health','/openapi.json'].includes(base))throw Error('The profile setting path cannot be '+base+', because the server answers that address itself.')
  const required=requiredFields(options.required)
  // The package takes a hand-written adapter of the shape {dialect, query(text, params) -> rows} with ?
  // placeholders. This one runs each statement on the SQLite built into Node.
  const db=await database(env,'profile')
  const store=createProfileStore({dialect:'sqlite',query:async(text,params=[])=>db.prepare(text).all(...params)})
  await store.migrate()

  // The account's address in the package's form, used wherever the profile has no address of its own.
  const accountEmail=user=>validateProfile({email:user.email},{required:[],partial:true}).profile.email??null
  const blank=user=>({user_id:String(user.id),...Object.fromEntries(COLUMNS.map(column=>[column,null])),email:accountEmail(user),created_at:null,updated_at:null})
  const read=async user=>{
    const stored=await store.get(user.id)
    if(!stored)return blank(user)
    if(!stored.email)stored.email=accountEmail(user)
    return stored
  }
  const answer=(status,profile,more={})=>json(status,{profile,...more,missing:missingFields(profile,required)})
  const signIn=()=>refuse(401,'Sign in first, then send Authorization: Bearer ACCESS_TOKEN.')

  async function save(request,user){
    const fields=await body(request)
    if(fields instanceof Response)return fields
    // The whole profile is written. An email left out is the account's address.
    const input=readProfileInput(fields)
    if(input.email===undefined||input.email===null||!String(input.email).trim())input.email=user.email
    const result=validateProfile(input,{required})
    if(!result.ok)return json(400,{error:{message:'Some fields need fixing.',status:400},errors:result.errors})
    return answer(200,await store.save(user.id,result.profile))
  }

  async function importDocument(request,user){
    const fields=await body(request)
    if(fields instanceof Response)return fields
    if(typeof fields.markdown!=='string'||!fields.markdown.trim())return refuse(400,'Send the OpenProfile.md text as markdown.')
    let found
    try{found=contactFromOpenProfile(fields.markdown)}
    catch{return refuse(422,'That OpenProfile.md could not be read.')}
    if(!Object.keys(found).length)return refuse(422,'No contact details were found in that OpenProfile.md.')
    // Like the package's saveOpenProfileContact: only blank fields are filled, nothing typed is replaced.
    // A profile with no address keeps the account's, so the document cannot put another one there.
    const before=await read(user)
    const profile=await store.fillBlanks(user.id,{...found,email:before.email??found.email})
    return answer(200,profile,{found:Object.keys(found),filled:COLUMNS.filter(column=>!before[column]&&profile[column])})
  }

  async function form(user){
    const nonce=randomBytes(18).toString('base64')
    const fields=renderProfileFields({values:user?await read(user):{},required})
    return new Response(formPage({title:config.title,base,fields,nonce}),{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',
      'content-security-policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}})
  }

  async function everyone(request,csv){
    if(!shared.admin?.(request))return refuse(403,'This route is for the owner. Send Authorization: Bearer with the value of TAVI_ADMIN_TOKEN.')
    if(csv){
      const profiles=[]
      for await(const one of store.all())profiles.push(one)
      return new Response(toCsv(profiles),{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="profiles.csv"','cache-control':'no-store'}})
    }
    const query=new URL(request.url).searchParams
    return json(200,await store.list({limit:query.get('limit')??undefined,after:query.get('after'),since:query.get('since')}))
  }

  return {
    // A signed-in caller runs the program only once the required fields are filled.
    async guard(request,{user}){
      if(!user||!required.length)return null
      const missing=missingFields(await read(user),required)
      if(!missing.length)return null
      return json(428,{error:{message:'Complete your profile before running the program. Missing: '+list(missing)+'. Send the profile with PUT '+base+'.',status:428},missing})
    },
    async handle(request){
      const path=new URL(request.url).pathname
      if(path!==base&&!path.startsWith(base+'/'))return null
      // Other features have loaded by the time a request arrives, so this is when auth is known.
      if(!shared.accounts)return refuse(501,'The profile feature needs accounts. Add auth() from "auth-system-tavi" to the program.')
      const route=request.method+' '+path.slice(base.length)
      if(route==='GET /all.csv')return everyone(request,true)
      if(route==='GET /all')return everyone(request,false)
      const user=await shared.session(request)
      if(route==='GET /form')return form(user)
      if(!['GET ','PUT ','POST ','POST /import'].includes(route))return refuse(404,'Not found. Try GET '+base+' or PUT '+base+'.')
      if(!user)return signIn()
      if(route==='GET ')return answer(200,await read(user))
      if(route==='POST /import')return importDocument(request,user)
      return save(request,user)
    }
  }
}
