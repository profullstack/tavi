// The apiKeys feature: @profullstack/api-key-manager issuing and checking API keys.
// tavi sync rewrites this file. Keys live in TAVI_DATA_DIR/api-keys.sqlite when that directory is
// set, otherwise in memory. The owner is whoever sends TAVI_ADMIN_TOKEN. With the auth feature in
// the same program, a signed-in account manages its own keys.
import {createHash} from 'node:crypto'
import {json,refuse,bearer,body,database} from './_shared.mjs'
import {createApiKeyManager} from '../vendor/api-key-manager/src/index.js'

const hash=value=>createHash('sha256').update(String(value)).digest('hex')

// The same contract as api-key-manager's MemoryAdapter, on the SQLite built into Node.
// The package hands saveKey the key in plain text and looks keys up by value. This adapter keeps
// a SHA-256 hash in place of the value and hashes each lookup, so the file never holds a usable key.
class SqliteAdapter{
  constructor(db){
    this.db=db
    db.exec('CREATE TABLE IF NOT EXISTS api_keys (id TEXT PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL)')
    db.exec('CREATE INDEX IF NOT EXISTS api_keys_user ON api_keys (user_id, created_at)')
    db.exec('CREATE TABLE IF NOT EXISTS api_key_windows (id TEXT PRIMARY KEY, started INTEGER NOT NULL, requests INTEGER NOT NULL)')
  }
  read(row){return row?JSON.parse(row.data):null}
  async saveKey(apiKey){
    // The caller's object keeps the plain key, because createKey returns it to show once.
    const stored={...apiKey,key:hash(apiKey.key)}
    this.db.prepare('INSERT INTO api_keys (id, key_hash, user_id, created_at, data) VALUES (?, ?, ?, ?, ?)').run(stored.id,stored.key,stored.userId,stored.createdAt,JSON.stringify(stored))
    return apiKey
  }
  async getKeyById(keyId){return this.read(this.db.prepare('SELECT data FROM api_keys WHERE id = ?').get(String(keyId)))}
  async getKeyByValue(keyValue){return this.read(this.db.prepare('SELECT data FROM api_keys WHERE key_hash = ?').get(hash(keyValue)))}
  async getKeysByUserId(userId){return this.db.prepare('SELECT data FROM api_keys WHERE user_id = ? ORDER BY created_at, id').all(String(userId)).map(row=>this.read(row))}
  async updateKey(keyId,updatedKey){
    const existing=await this.getKeyById(keyId)
    if(!existing)return null
    // The id, the owner and the stored hash never change. The package does not change them either.
    const next={...updatedKey,id:existing.id,key:existing.key,userId:existing.userId,createdAt:existing.createdAt}
    this.db.prepare('UPDATE api_keys SET data = ? WHERE id = ?').run(JSON.stringify(next),existing.id)
    return next
  }
  async deleteKey(keyId){
    this.db.prepare('DELETE FROM api_key_windows WHERE id = ?').run(String(keyId))
    return this.db.prepare('DELETE FROM api_keys WHERE id = ?').run(String(keyId)).changes>0
  }
  // A fixed window per key, as the memory adapter counts it: the window starts at the first request
  // and the count starts again once the window is over.
  async checkRateLimit(keyId,{windowMs,maxRequests}){
    const now=Date.now(),row=this.db.prepare('SELECT started, requests FROM api_key_windows WHERE id = ?').get(String(keyId))
    if(!row||now-row.started>windowMs){
      if(maxRequests<1)return false
      this.db.prepare('INSERT INTO api_key_windows (id, started, requests) VALUES (?, ?, 1) ON CONFLICT(id) DO UPDATE SET started = excluded.started, requests = 1').run(String(keyId),now)
      return true
    }
    if(row.requests>=maxRequests)return false
    this.db.prepare('UPDATE api_key_windows SET requests = requests + 1 WHERE id = ?').run(String(keyId))
    return true
  }
  // Two reads the package has no call for: every key for the owner's list, and a count for the cap.
  everyKey(){return this.db.prepare('SELECT data FROM api_keys ORDER BY created_at, id').all().map(row=>this.read(row))}
  count(userId){return this.db.prepare('SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ?').get(String(userId)).n}
}

// An account may hold this many keys. The owner has no cap.
const CAP=20
const view=({id,name,userId,permissions,isActive,createdAt,lastUsedAt,expiresAt})=>({id,name,owner:userId,permissions,isActive,createdAt,lastUsedAt,expiresAt})

export default async function apiKeys({options},_config,env=process.env,shared={}){
  const base=options.path??'/api-keys'
  if(!/^\/[a-z0-9](?:[a-z0-9/-]{0,61}[a-z0-9])?$/.test(base)||['/run','/health','/openapi.json'].includes(base))
    throw Error('Use a path such as "/api-keys" for the path setting of apiKeys')
  const windowMs=60000
  const adapter=new SqliteAdapter(await database(env,'api-keys'))
  const manager=createApiKeyManager({adapter,rateLimit:{windowMs,maxRequests:Math.max(1,Math.floor(options.limit??60))}})
  // Who may manage keys: the owner, or the signed-in account when the auth feature is on.
  const caller=async request=>{
    if(shared.admin?.(request))return {userId:'owner',owner:true}
    const user=shared.accounts?await shared.session(request):null
    return user?{userId:'account:'+user.id,owner:false}:null
  }
  const used=new WeakMap()
  return {
    async handle(request){
      const path=new URL(request.url).pathname
      if(path!==base&&!path.startsWith(base+'/'))return null
      const id=path===base?null:path.slice(base.length+1)
      if(id!==null&&!/^[\w-]{1,64}$/.test(id))return refuse(404,'Not found. Try GET '+base+' or DELETE '+base+'/ID.')
      if(id===null?!['GET','POST'].includes(request.method):request.method!=='DELETE')
        return refuse(405,id===null?'Use GET or POST '+base+'.':'Use DELETE '+base+'/ID.')
      const who=await caller(request)
      if(!who)return refuse(401,shared.accounts
        ?'Sign in first and send Authorization: Bearer ACCESS_TOKEN. The owner sends the value of TAVI_ADMIN_TOKEN the same way.'
        :'Only the owner manages keys. Send Authorization: Bearer and the value of TAVI_ADMIN_TOKEN.')
      if(request.method==='GET'){
        const list=who.owner?adapter.everyKey():await adapter.getKeysByUserId(who.userId)
        return json(200,{keys:list.map(view)})
      }
      if(request.method==='DELETE'){
        const found=await adapter.getKeyById(id)
        // An account is told the same thing about a key that is not its own as about one that does not exist.
        if(!found||!(await manager.deleteKey(id,who.owner?found.userId:who.userId)))return refuse(404,'There is no key with that id.')
        return json(200,{revoked:true,id})
      }
      const fields=await body(request)
      if(fields instanceof Response)return fields
      const name=typeof fields.name==='string'?fields.name.trim():''
      if(!name||name.length>80)return refuse(400,'Give the key a name of 1 to 80 characters.')
      const permissions=fields.permissions??{}
      if(!permissions||typeof permissions!=='object'||Array.isArray(permissions))return refuse(400,'Send permissions as a JSON object, such as {"read": true}.')
      let expiresAt=null
      if(fields.expiresAt!==undefined&&fields.expiresAt!==null){
        const time=typeof fields.expiresAt==='string'?Date.parse(fields.expiresAt):NaN
        if(!(time>Date.now()))return refuse(400,'Send expiresAt as a date in the future, such as "2030-01-31T00:00:00Z".')
        expiresAt=new Date(time).toISOString()
      }
      if(!who.owner&&adapter.count(who.userId)>=CAP)return refuse(409,'An account holds up to '+CAP+' keys. Revoke one with DELETE '+base+'/ID first.')
      const made=await manager.createKey({userId:who.userId,name,permissions,expiresAt})
      // The only answer that carries the key. It cannot be read again.
      return json(201,{...view(made),key:made.key})
    },
    async guard(request){
      if(!options.protect)return null
      const key=request.headers.get('x-api-key')?.trim()||bearer(request)
      if(!key)return refuse(401,'This program needs an API key. Send it in the X-API-Key header or as Authorization: Bearer API_KEY.')
      const info=await manager.validateKey(key)
      if(!info)return refuse(401,'That API key is not valid. It may have expired or been revoked.')
      if(!(await manager.checkRateLimit(info.id)))
        return json(429,{error:{message:'That API key has used its '+manager.rateLimit.maxRequests+' requests for this minute.',status:429}},{'retry-after':String(windowMs/1000)})
      used.set(request,info)
      return null
    },
    // Which key ran it, by id and name. The key itself never goes into an answer.
    async ran({result,request}){
      const info=request&&used.get(request)
      if(info)result.apiKey={id:info.id,name:info.name}
    }
  }
}
