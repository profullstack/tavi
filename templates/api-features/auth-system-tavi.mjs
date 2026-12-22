// The auth feature: @profullstack/auth-system with email and password accounts.
// tavi sync rewrites this file. Accounts live in TAVI_DATA_DIR/auth.sqlite when that directory is
// set, otherwise in memory. Set AUTH_SECRET to 32 or more random characters. Without it the secret is
// kept in TAVI_DATA_DIR/auth-secret, or made fresh on every start when there is no data directory.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {randomBytes,randomUUID} from 'node:crypto'
import {createAuthSystem,MemoryAdapter} from '../vendor/auth-system/src/index.js'

// The same contract as auth-system's MemoryAdapter, on the SQLite built into Node.
class SqliteAdapter{
  constructor(db,keepSeconds){
    this.db=db
    db.exec('CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, data TEXT NOT NULL)')
    db.exec('CREATE TABLE IF NOT EXISTS auth_revoked (token TEXT PRIMARY KEY, at INTEGER NOT NULL)')
    // A revoked token cannot outlive the longest token, so older rows are dead weight.
    db.prepare('DELETE FROM auth_revoked WHERE at < ?').run(Math.floor(Date.now()/1000)-keepSeconds)
  }
  read(row){return row?JSON.parse(row.data):null}
  async createUser(data){
    const now=new Date().toISOString()
    const user={id:data.id||randomUUID(),email:data.email,password:data.password,profile:data.profile||{},emailVerified:data.emailVerified||false,
      createdAt:data.createdAt||now,updatedAt:data.updatedAt||now,lastLoginAt:null}
    this.db.prepare('INSERT INTO auth_users (id, email, data) VALUES (?, ?, ?)').run(user.id,user.email.toLowerCase(),JSON.stringify(user))
    return {...user}
  }
  async getUserById(id){return this.read(this.db.prepare('SELECT data FROM auth_users WHERE id = ?').get(String(id)))}
  async getUserByEmail(email){return this.read(this.db.prepare('SELECT data FROM auth_users WHERE email = ?').get(String(email).toLowerCase()))}
  async updateUser(id,updates){
    const user=await this.getUserById(id)
    if(!user)throw new Error('User not found')
    const next={...user,...updates,profile:updates.profile?{...user.profile,...updates.profile}:user.profile,updatedAt:new Date().toISOString()}
    this.db.prepare('UPDATE auth_users SET email = ?, data = ? WHERE id = ?').run(next.email.toLowerCase(),JSON.stringify(next),String(id))
    return {...next}
  }
  async deleteUser(id){return this.db.prepare('DELETE FROM auth_users WHERE id = ?').run(String(id)).changes>0}
  async invalidateToken(token){this.db.prepare('INSERT OR IGNORE INTO auth_revoked (token, at) VALUES (?, ?)').run(String(token),Math.floor(Date.now()/1000))}
  async isTokenInvalidated(token){return !!this.db.prepare('SELECT 1 FROM auth_revoked WHERE token = ?').get(String(token))}
}

function secretFor(dir,env){
  if(env.AUTH_SECRET){
    if(env.AUTH_SECRET.length<32)throw Error('Set AUTH_SECRET to 32 or more random characters')
    return env.AUTH_SECRET
  }
  if(!dir){
    console.warn('auth: no AUTH_SECRET and no TAVI_DATA_DIR. Sign-ins end when this process stops.')
    return randomBytes(48).toString('base64url')
  }
  const file=join(dir,'auth-secret')
  if(!existsSync(file))writeFileSync(file,randomBytes(48).toString('base64url'),{mode:0o600,flag:'wx'})
  return readFileSync(file,'utf8').trim()
}

const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}})
const refuse=(status,message)=>json(status,{error:{message,status}})
const bearer=request=>/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')??'')?.[1]??null

export default async function auth({options},config,env=process.env,shared={}){
  const base=options.path??'/auth',dir=env.TAVI_DATA_DIR
  const access=(options.accessMinutes??60)*60,refresh=(options.refreshDays??7)*86400
  let adapter=new MemoryAdapter()
  if(dir){
    const {DatabaseSync}=await import('node:sqlite')
    mkdirSync(dir,{recursive:true})
    const db=new DatabaseSync(join(dir,'auth.sqlite'))
    db.exec('PRAGMA journal_mode=WAL')
    adapter=new SqliteAdapter(db,refresh)
  }
  // Mail goes to a webhook you run (AUTH_MAIL_WEBHOOK): it gets {to, from, subject, text, html} as JSON.
  // Without one there is no way to prove an address, so new accounts are usable at once and reset is off.
  const hook=env.AUTH_MAIL_WEBHOOK
  const sendEmail=hook?async message=>{
    const reply=await fetch(hook,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(message),signal:AbortSignal.timeout(10000)})
    if(!reply.ok)throw Error('The mail webhook answered '+reply.status)
  }:null
  const system=createAuthSystem({adapter,tokenOptions:{secret:secretFor(dir,env),accessTokenExpiry:access,refreshTokenExpiry:refresh},
    passwordOptions:{minLength:options.minLength??8},emailOptions:{sendEmail,fromEmail:env.AUTH_MAIL_FROM??'noreply@example.com'}})
  const session=async request=>{
    const token=bearer(request)
    const user=token?await system.validateToken(token).catch(()=>null):null
    return user?{id:user.userId,email:user.email,name:user.profile?.name||user.email.split('@')[0],token}:null
  }
  // Messages auth-system uses for a caller's own mistake. Anything else is ours and stays out of the reply.
  const mistakes=/^(Invalid |User with this email|Email not verified|Current password|User not found|Token )/
  const routes={
    'POST /register':async body=>json(201,await system.register({email:body.email,password:body.password,profile:typeof body.name==='string'?{name:body.name.slice(0,60)}:{},autoVerify:!sendEmail})),
    'POST /login':async body=>json(200,await system.login({email:body.email,password:body.password})),
    'POST /refresh':async body=>json(200,await system.refreshToken(body.refreshToken)),
    'POST /logout':async(body,user)=>json(200,await system.logout(body.refreshToken,user?.token)),
    'GET /me':async(_body,user)=>user?json(200,await system.getProfile(user.id)):refuse(401,'Sign in first.'),
    'POST /profile':async(body,user)=>user?json(200,await system.updateProfile({userId:user.id,profile:body.profile&&typeof body.profile==='object'?body.profile:{}})):refuse(401,'Sign in first.'),
    'POST /password':async(body,user)=>user?json(200,await system.changePassword({userId:user.id,currentPassword:body.currentPassword,newPassword:body.newPassword})):refuse(401,'Sign in first.'),
    'POST /password/reset':async body=>sendEmail?json(200,await system.resetPassword(body.email)):refuse(501,'Password reset needs AUTH_MAIL_WEBHOOK.'),
    'POST /password/confirm':async body=>json(200,await system.resetPasswordConfirm({token:body.token,password:body.password})),
    'POST /verify':async body=>json(200,await system.verifyEmail(body.token))
  }
  shared.session=session
  shared.accounts=true
  return {
    // POST /run is closed to callers without a valid access token when the program says protect.
    guard:async request=>options.protect&&!(await session(request))?refuse(401,'Sign in first: POST '+base+'/login, then send Authorization: Bearer ACCESS_TOKEN.'):null,
    async handle(request){
      const path=new URL(request.url).pathname
      if(path!==base&&!path.startsWith(base+'/'))return null
      const route=routes[request.method+' '+path.slice(base.length)]
      if(!route)return refuse(404,'Not found. Try POST '+base+'/register or POST '+base+'/login.')
      let body={}
      if(request.method==='POST'){
        try{body=await request.json()}catch{return refuse(400,'The body is not valid JSON.')}
        if(!body||typeof body!=='object'||Array.isArray(body))return refuse(400,'Expected a JSON object.')
      }
      try{return await route(body,await session(request))}
      catch(e){
        if(mistakes.test(e?.message??''))return refuse(/Invalid email or password|token|Current password/i.test(e.message)?401:/already exists/.test(e.message)?409:400,e.message)
        throw e
      }
    }
  }
}
