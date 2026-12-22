// The vault feature: @profullstack/sealed-secrets as a key vault for each account.
// tavi sync rewrites this file. Sealed records live in TAVI_DATA_DIR/vault.sqlite when that directory
// is set, otherwise in memory. The browser does all of the cryptography. This server stores the sealed
// vault record and one sealed blob of secrets per account, and it has nothing that opens either.
// The program also needs auth() from "auth-system-tavi": the vault belongs to the signed-in account.
import {readFileSync} from 'node:fs'
import {json,database} from './_shared.mjs'
import {createSealer,isCipherBlob} from '../vendor/sealed-secrets/src/index.js'
import {createVaultHandlers,VaultHttpError} from '../vendor/sealed-secrets/src/vault-server.js'
import {keyVaultCardHtml,escapeHtml} from '../vendor/sealed-secrets/src/vault-card.js'

const NAME=/^[a-z0-9][a-z0-9._-]{0,63}$/
const BASE64=/^[A-Za-z0-9+/]+={0,2}$/
const NO_AUTH='The vault needs accounts. Add auth() from "auth-system-tavi" to the program and run tavi sync.'
const SIGN_IN='Sign in first. Send Authorization: Bearer ACCESS_TOKEN.'

// The browser files of the package, served as they are. A module script imports them by relative path.
const ASSETS=['seal.js','vault-ui.js','vault-ui-auto.js']
const asset=name=>readFileSync(new URL('../vendor/sealed-secrets/src/'+name,import.meta.url))

// An AES-GCM blob as the package writes it: base64 text, a 12 byte iv and a 16 byte tag. Anything else
// in the object is dropped, so a field a client adds by mistake is never stored.
const blob=v=>isCipherBlob(v)&&BASE64.test(v.ciphertext)&&BASE64.test(v.iv)&&v.iv.length===16&&BASE64.test(v.tag)&&v.tag.length===24
  ?{ciphertext:v.ciphertext,iv:v.iv,tag:v.tag}:null

// The stored form of a seal record: the fields the package defines and nothing else.
function storedSeal(seal){
  const wrapped_dek=blob(seal.wrapped_dek),key_check=blob(seal.key_check),inbox_private_sealed=blob(seal.inbox_private_sealed)
  const recovery_wrapped_dek=seal.recovery_wrapped_dek===null?null:blob(seal.recovery_wrapped_dek)
  const sound=wrapped_dek&&key_check&&inbox_private_sealed&&(seal.recovery_wrapped_dek===null||recovery_wrapped_dek)&&
    Number.isSafeInteger(seal.kdf.iterations)&&seal.kdf.iterations<=10_000_000&&
    BASE64.test(seal.kdf.salt)&&seal.kdf.salt.length<=64&&BASE64.test(seal.inbox_public_key)&&seal.inbox_public_key.length<=256
  if(!sound)throw new VaultHttpError(400,'A sealed vault record is required.')
  return JSON.stringify({v:seal.v,kdf:{alg:seal.kdf.alg,iterations:seal.kdf.iterations,salt:seal.kdf.salt},
    wrapped_dek,recovery_wrapped_dek,key_check,inbox_public_key:seal.inbox_public_key,inbox_private_sealed})
}

const slug=text=>String(text??'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64)

const STYLE=`:root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}
body{margin:0;padding:1.5rem}
main{max-width:40rem;margin:0 auto}
h1{font-size:1.5rem}
h2{font-size:1.15rem;margin-top:0}
.card{border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:.5rem;padding:1rem;margin:1rem 0}
.stack{display:grid;gap:.6rem}
.muted{opacity:.75}
.small{font-size:.875rem}
.error{color:#c0271f}
input,select,button{font:inherit;padding:.45rem .6rem}
input[type=text],input[type=password],input:not([type]){width:100%;box-sizing:border-box}
ul{padding:0;list-style:none}
li{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;padding:.35rem 0;border-top:1px solid color-mix(in srgb,currentColor 15%,transparent)}
code{word-break:break-all}
[hidden]{display:none!important}
`

// The script of the demonstration page. It mounts the package's vault UI on the card the server draws
// and adds a short list of secrets. The access token and the data key stay in variables of this page.
const SCRIPT=`import {mountKeyVault} from './assets/vault-ui.js'
import {createSealer,base64ToBytes,wipe} from './assets/seal.js'

const main=document.querySelector('[data-vault-demo]'),{base,app,scope}=main.dataset
const $=name=>main.querySelector('[data-'+name+']')
const sealer=createSealer({app,scope})
let token='',dek=null,userId='',mounted=null,revision=0,secrets={},drawn=0

const say=(text,bad)=>{const note=$('note');note.textContent=text;note.className=bad?'error':'notice'}
const reason=async reply=>{
  const out=await reply.json().catch(()=>({}))
  return typeof out.error==='string'?out.error:out.error?.message??'That did not work ('+reply.status+').'
}
const forget=()=>{if(dek)wipe(dek);dek=null}

// Every request carries the access token. The vault UI sends the data key to POST /unlock, where the
// server checks it. This page keeps its own copy in memory so it can seal and open the secrets.
async function call(url,init={}){
  const reply=await fetch(url,{...init,credentials:'omit',headers:{...init.headers,authorization:'Bearer '+token}})
  if(init.method==='POST'&&url===base+'/unlock'&&reply.ok){
    forget()
    try{dek=base64ToBytes(JSON.parse(init.body).dek)}catch{dek=null}
    queueMicrotask(showSecrets)
  }
  if(init.method==='POST'&&url===base+'/lock'){
    forget()
    queueMicrotask(showSecrets)
  }
  return reply
}

function signOut(text,bad){
  token=''
  forget()
  mounted?.destroy()
  mounted=null
  $('card').replaceChildren()
  $('token-form').hidden=false
  $('signed').hidden=true
  $('secrets').hidden=true
  say(text,bad)
}

async function showCard(){
  const reply=await call(base+'/card?held='+(dek?1:0))
  if(reply.status===401)return signOut('That token was not accepted. Sign in again and paste the new access token.',true)
  if(!reply.ok)return say(await reason(reply),true)
  mounted?.destroy()
  $('card').innerHTML=await reply.text()
  const root=$('card').querySelector('[data-key-vault]')
  userId=root.dataset.user
  mounted=mountKeyVault(root,{fetch:call,reload:showCard})
  await showSecrets()
}

async function showSecrets(){
  const turn=++drawn,list=$('list')
  $('secrets').hidden=!token
  $('add').hidden=!dek
  if(!dek){
    list.replaceChildren()
    $('hint').textContent='Create or unlock the vault above to read and add secrets.'
    return
  }
  const reply=await call(base+'/secrets')
  if(turn!==drawn)return
  if(!reply.ok)return say(await reason(reply),true)
  const out=await reply.json()
  let opened={}
  try{if(out.secrets)opened=await sealer.unsealSecrets(dek,out.secrets,userId)}
  catch{return say('The stored secrets do not open with this vault key.',true)}
  if(turn!==drawn)return
  revision=out.revision
  secrets=opened
  const names=Object.keys(secrets).sort()
  $('hint').textContent=names.length?'Sealed secrets: '+names.length+'. Values are opened in this page only.':'No secrets yet.'
  list.replaceChildren(...names.map(name=>{
    const item=document.createElement('li'),label=document.createElement('strong'),value=document.createElement('code')
    const show=document.createElement('button'),remove=document.createElement('button')
    label.textContent=name
    value.hidden=true
    show.type=remove.type='button'
    show.textContent='Show'
    remove.textContent='Remove'
    show.addEventListener('click',()=>{
      value.hidden=!value.hidden
      value.textContent=value.hidden?'':secrets[name]
      show.textContent=value.hidden?'Show':'Hide'
    })
    remove.addEventListener('click',()=>{
      const next={...secrets}
      delete next[name]
      save(next)
    })
    item.append(label,value,show,remove)
    return item
  }))
}

async function save(next){
  if(!dek)return say('Unlock the vault first.',true)
  const sealed=await sealer.sealSecrets(dek,next,userId)
  const reply=await call(base+'/secrets',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({secrets:sealed,revision})})
  if(reply.ok)say('Saved. The server received ciphertext only.')
  else say(await reason(reply),true)
  await showSecrets()
}

$('token-form').addEventListener('submit',event=>{
  event.preventDefault()
  const field=event.target.elements.token
  token=field.value.trim()
  field.value=''
  if(!token)return say('Paste an access token first.',true)
  $('token-form').hidden=true
  $('signed').hidden=false
  say('')
  showCard().catch(()=>say('The vault could not be loaded.',true))
})
$('forget').addEventListener('click',()=>signOut('The token and the vault key were removed from this page.'))
$('add').addEventListener('submit',event=>{
  event.preventDefault()
  const {name,value}=event.target.elements
  if(!name.value.trim()||!value.value)return say('Give the secret a name and a value.',true)
  const next={...secrets,[name.value.trim()]:value.value}
  name.value=value.value=''
  save(next).catch(()=>say('The secret could not be saved.',true))
})
if(!globalThis.crypto?.subtle)say('This browser cannot do the encryption the vault needs. Use a current browser over https.',true)
`

export default async function vault({options},config,env=process.env,shared={}){
  const base=options.path??'/vault',title=(options.title??'Key vault').slice(0,80)
  if(!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(base)||base.endsWith('/'))throw Error('vault: use a path such as "/vault"')
  if(env.VAULT_APP&&!NAME.test(env.VAULT_APP))throw Error('Set VAULT_APP to a short lowercase name such as "my-app"')
  if(!env.TAVI_DATA_DIR)console.warn('vault: no TAVI_DATA_DIR. Vaults are lost when this process stops.')
  const db=await database(env,'vault')
  db.exec('CREATE TABLE IF NOT EXISTS vault_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  db.exec('CREATE TABLE IF NOT EXISTS vault_seals (user_id TEXT PRIMARY KEY, seal TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)')
  db.exec('CREATE TABLE IF NOT EXISTS vault_secrets (user_id TEXT PRIMARY KEY, secrets TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL)')
  // A sealed record only opens under the app name it was made with, so the name is fixed at the first
  // start: VAULT_APP when set, otherwise the program title as a slug. Changing the title later keeps it.
  const kept=db.prepare("SELECT value FROM vault_meta WHERE key = 'app'").get()?.value
  const app=env.VAULT_APP||kept||slug(config.title)||'tavi-app',scope='user_settings'
  if(app!==kept)db.prepare("INSERT INTO vault_meta (key, value) VALUES ('app', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(app)
  const sealer=createSealer({app,scope})

  const store={
    async get(id){
      const row=db.prepare('SELECT seal FROM vault_seals WHERE user_id = ?').get(id)
      return row?JSON.parse(row.seal):null
    },
    async create(id,seal){
      const now=new Date().toISOString()
      return db.prepare('INSERT OR IGNORE INTO vault_seals (user_id, seal, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id,storedSeal(seal),now,now).changes>0
    },
    async replace(id,seal){
      db.prepare('UPDATE vault_seals SET seal = ?, updated_at = ? WHERE user_id = ?').run(storedSeal(seal),new Date().toISOString(),id)
    }
  }
  // Unlocking proves the caller holds the data key. The key is checked by the package and dropped: this
  // server has no use for it, so it keeps only the time until which the vault counts as unlocked.
  const open=new Map()
  const status=id=>{
    const until=open.get(id)
    if(!until||until<=Date.now()){
      open.delete(id)
      return {unlocked:false,expiresAt:null}
    }
    return {unlocked:true,expiresAt:new Date(until).toISOString()}
  }
  const handlers=createVaultHandlers({sealer,store,status,
    view:async id=>({app,scope,userId:id}),
    onUnlock:async(id,_dek,ttl)=>{
      const now=Date.now()
      if(open.size>=10000)for(const [key,until] of open)if(until<=now)open.delete(key)
      open.set(id,now+ttl*1000)
      return {expiresAt:new Date(now+ttl*1000).toISOString()}
    },
    onLock:id=>{open.delete(id)}})

  const secretsOf=id=>db.prepare('SELECT secrets, revision, updated_at FROM vault_secrets WHERE user_id = ?').get(id)
  const readSecrets=id=>{
    const row=secretsOf(id)
    return {status:200,body:row?{secrets:JSON.parse(row.secrets),revision:row.revision,updatedAt:row.updated_at}:{secrets:null,revision:0,updatedAt:null}}
  }
  // The whole secret map is one blob sealed by the browser. revision stops two pages overwriting each other.
  const writeSecrets=(id,body)=>{
    if(!db.prepare('SELECT 1 FROM vault_seals WHERE user_id = ?').get(id))throw new VaultHttpError(404,'Set up your key vault first.','vault_missing')
    const sealed=blob(body.secrets)
    if(!sealed)throw new VaultHttpError(400,'Send secrets as a sealed blob with ciphertext, iv and tag.')
    const current=secretsOf(id)?.revision??0
    if(body.revision!==current)throw new VaultHttpError(409,'The secrets changed since you read them. Read them again and retry.','revision_conflict')
    const now=new Date().toISOString()
    db.prepare('INSERT INTO vault_secrets (user_id, secrets, revision, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET secrets = excluded.secrets, revision = excluded.revision, updated_at = excluded.updated_at')
      .run(id,JSON.stringify(sealed),current+1,now)
    return {status:200,body:{revision:current+1,updatedAt:now}}
  }
  // The routes of the package's mountVaultRoutes, then the two for the sealed secrets.
  const routes={
    'GET ':id=>handlers.get(id),
    'POST ':(id,body)=>handlers.create(id,body),
    'PUT ':(id,body)=>handlers.replace(id,body),
    'POST /unlock':(id,body)=>handlers.unlock(id,body),
    'POST /lock':id=>handlers.lock(id),
    'GET /secrets':id=>readSecrets(id),
    'PUT /secrets':(id,body)=>writeSecrets(id,body)
  }

  const files=new Map(ASSETS.map(name=>[name,asset(name)]))
  const guarded={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}
  const page=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="ui.css">
</head>
<body>
<main data-vault-demo data-base="${escapeHtml(base)}" data-app="${escapeHtml(app)}" data-scope="${escapeHtml(scope)}">
<h1>${escapeHtml(title)}</h1>
<p class="muted">This is a demonstration page for the vault routes. A real app replaces it with its own page.</p>
<form data-token-form class="stack" autocomplete="off">
<label>Access token <input type="password" name="token" autocomplete="off" spellcheck="false" required></label>
<button type="submit">Use this token</button>
<p class="muted small">Paste the accessToken you received when you signed in. It is kept in the memory of this page only and is gone when you reload.</p>
</form>
<p data-signed hidden><button type="button" data-forget>Forget the token</button></p>
<p data-note class="notice" aria-live="polite"></p>
<div data-card></div>
<section data-secrets class="card" hidden>
<h2>Secrets</h2>
<p data-hint class="muted small"></p>
<ul data-list></ul>
<form data-add class="stack" autocomplete="off" hidden>
<input type="text" name="name" maxlength="64" placeholder="Name, such as GITHUB_TOKEN" aria-label="Secret name" required>
<input type="password" name="value" maxlength="4000" autocomplete="off" placeholder="Secret value" aria-label="Secret value" required>
<button type="submit">Seal and save</button>
</form>
</section>
<noscript><p>This page needs JavaScript: the encryption runs in your browser.</p></noscript>
</main>
<script type="module" src="ui.js"></script>
</body>
</html>
`
  const text=(body,type,headers=guarded)=>new Response(body,{status:200,headers:{'content-type':type,...headers}})
  // The page loads scripts and styles from this server only and its forms cannot be posted anywhere.
  const policy="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  const fail=(status,message,code)=>json(status,code?{error:message,code}:{error:message})

  return {
    // Errors use the shape of the package, {"error": "A sentence.", "code": "..."}, because its browser client reads it.
    async handle(request){
      const url=new URL(request.url),path=url.pathname
      if(path!==base&&!path.startsWith(base+'/'))return null
      // auth may load after this feature, so whether accounts are on is asked when a request arrives.
      if(!shared.accounts)return fail(501,NO_AUTH,'auth_missing')
      const rest=path.slice(base.length),route=routes[request.method+' '+rest]
      try{
        if(request.method==='GET'){
          if(rest==='/ui')return text(page,'text/html; charset=utf-8',{...guarded,'content-security-policy':policy})
          if(rest==='/ui.js')return text(SCRIPT,'text/javascript; charset=utf-8')
          if(rest==='/ui.css')return text(STYLE,'text/css; charset=utf-8')
          if(rest.startsWith('/assets/')){
            const file=files.get(rest.slice(8))
            return file?text(file,'text/javascript; charset=utf-8',{'cache-control':'no-cache','x-content-type-options':'nosniff'}):fail(404,'There is no such file.')
          }
        }
        if(!route&&!(request.method==='GET'&&rest==='/card'))return fail(404,'Not found. Try GET '+base+' or GET '+base+'/ui.')
        const user=await shared.session(request)
        if(!user)return fail(401,SIGN_IN,'signed_out')
        const id=String(user.id)
        if(!route){
          // The card of the package for this account. held says whether the page still has the data key.
          const state=status(id)
          return text(keyVaultCardHtml({app,scope,userId:id,endpoint:base,title,
            vault:{exists:!!(await store.get(id)),unlocked:state.unlocked&&url.searchParams.get('held')==='1',expiresAt:state.expiresAt},
            intro:['Your passphrase and your recovery key stay in this browser. The server stores sealed records only.']}),'text/html; charset=utf-8')
        }
        // Like mountVaultRoutes, a body that is not a JSON object counts as an empty one.
        let body={}
        if(request.method!=='GET'){
          const sent=await request.json().catch(()=>null)
          if(sent&&typeof sent==='object'&&!Array.isArray(sent))body=sent
          // A data key that is not base64 cannot be the right one. Empty text makes the package answer 403.
          if(body.dek!==undefined&&!(typeof body.dek==='string'&&BASE64.test(body.dek)&&body.dek.length<=64))body={...body,dek:''}
        }
        const out=await route(id,body)
        return json(out.status,out.body)
      }catch(e){
        if(e instanceof VaultHttpError)return fail(e.status,e.message,e.code)
        throw e
      }
    }
  }
}
