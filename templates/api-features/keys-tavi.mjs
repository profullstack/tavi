// The keys feature: @profullstack/keys checking Power Keys in front of the program.
// tavi sync rewrites this file. A Power Key is signed with Ed25519 and checked here with the public
// half, so nothing is stored and no other service is called. The trusted signers are the list that
// ships in the package, plus the ones in KEYS_PUBLIC_KEYS. KEYS_REVOKED lists subjects to refuse.
import {json,refuse} from './_shared.mjs'
import {HEADER,PROFULLSTACK_KEYS,keyFrom,keyIdFor,verifyKey} from '../vendor/keys/src/index.js'

// KEYS_PUBLIC_KEYS: public keys as generateKeypair() returns them, separated by commas or spaces.
// An entry is PUBLICKEY, or KID=PUBLICKEY for keys that were minted with a key id of their own.
async function signers(env){
  const trusted={...PROFULLSTACK_KEYS}
  const wrong='Set KEYS_PUBLIC_KEYS to Ed25519 public keys separated by commas, each written as PUBLICKEY or KID=PUBLICKEY with a 43 character base64url key'
  for(const entry of (env.KEYS_PUBLIC_KEYS??'').split(/[\s,]+/).filter(Boolean)){
    const match=/^(?:([A-Za-z0-9_-]{1,64})=)?([A-Za-z0-9_-]{43})$/.exec(entry)
    if(!match)throw Error(wrong)
    try{await crypto.subtle.importKey('jwk',{kty:'OKP',crv:'Ed25519',x:match[2]},{name:'Ed25519'},false,['verify'])}
    catch{throw Error(wrong)}
    const kid=match[1]??await keyIdFor(match[2])
    if(Object.hasOwn(trusted,kid)&&trusted[kid]!==match[2])throw Error('KEYS_PUBLIC_KEYS names the key id '+kid+' twice, or for a key the package already ships. Give each key its own id')
    trusted[kid]=match[2]
  }
  return trusted
}

export default async function keys({options},_config,env=process.env){
  const scope=options.scope
  if(scope!==undefined&&!/^[\w.:-]{1,64}$/.test(scope))throw Error('Use one service name without spaces for the scope setting of keys, such as "tavi"')
  const publicKeys=await signers(env)
  const revoked=new Set((env.KEYS_REVOKED??'').split(',').map(s=>s.trim()).filter(Boolean))
  const header=HEADER.replace(/(^|-)([a-z])/g,(_all,dash,letter)=>dash+letter.toUpperCase())
  const where='Send a Power Key in the '+header+' header or as Authorization: Bearer pfs_...'
  // One check per request: guard and ran see the same Request.
  const checked=new WeakMap()
  const check=request=>{
    if(!checked.has(request))checked.set(request,(async()=>{
      const token=keyFrom(request)
      if(!token)return {ok:false,reason:'missing'}
      const result=await verifyKey(token,{publicKeys,revoked})
      if(!result.ok)return result
      const carried=String(result.claims.scope??'').split(/\s+/)
      if(scope&&!carried.includes('*')&&!carried.includes(scope))return {ok:false,reason:'wrong scope'}
      return result
    })())
    return checked.get(request)
  }
  // The package's reasons, as an answer. A caller with no usable key gets 401, and a key that is
  // genuine but may not be used here (revoked, or sold for something else) gets 403.
  const refusal=reason=>
    reason==='missing'?refuse(401,'This program needs a Power Key. '+where)
    :reason==='expired'?refuse(401,'That Power Key has expired. '+where)
    :reason==='revoked'?refuse(403,'That Power Key has been revoked.')
    :reason==='wrong scope'?refuse(403,'That Power Key does not cover '+scope+'.')
    :refuse(401,'That Power Key is not valid. '+where)
  return {
    async handle(request){
      if(new URL(request.url).pathname!=='/keys/verify')return null
      if(request.method!=='GET')return refuse(405,'Use GET /keys/verify.')
      const result=await check(request)
      if(!result.ok)return json(200,{valid:false,reason:result.reason})
      const {sub,plan,scope:carried,kid,iat,exp}=result.claims
      return json(200,{valid:true,key:{sub,plan,scope:carried,kid,iat,exp:exp??null}})
    },
    async guard(request){
      if(!options.protect)return null
      const result=await check(request)
      return result.ok?null:refusal(result.reason)
    },
    // Who ran it, by the claims the key carries. The key itself never goes into an answer.
    async ran({result,request}){
      const found=request?await check(request):null
      if(found?.ok)result.key={sub:found.claims.sub,plan:found.claims.plan}
    }
  }
}
