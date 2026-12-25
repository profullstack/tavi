// Shared code snippets: anyone can make one without an account, and only people with the link can find it.
// POST /api/snippets {source,input} answers {id,url,raw,key}. GET /api/snippets/ID is JSON and /ID/raw is plain text.
// DELETE /api/snippets/ID with "Authorization: Bearer KEY" removes it. Only a digest of the key is stored.
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto'
export const MAX=16384
const digest=text=>createHash('sha256').update(text).digest()
const DAY=24*3600*1000
export function createSnippets(db,{origin='',perMinute=10,perDay=100,maxBytes=100*1048576,now=Date.now}={}){
  db.exec('CREATE TABLE IF NOT EXISTS snippets(id TEXT PRIMARY KEY, source TEXT NOT NULL, input TEXT NOT NULL, key BLOB NOT NULL, bytes INTEGER NOT NULL, created INTEGER NOT NULL, opened INTEGER NOT NULL)')
  const insert=db.prepare('INSERT INTO snippets VALUES(?,?,?,?,?,?,?)')
  const find=db.prepare('SELECT * FROM snippets WHERE id=?')
  const touch=db.prepare('UPDATE snippets SET opened=? WHERE id=?')
  const remove=db.prepare('DELETE FROM snippets WHERE id=?')
  const old=db.prepare('DELETE FROM snippets WHERE opened<?')
  const size=db.prepare('SELECT COALESCE(SUM(bytes),0) AS n FROM snippets')
  // A snippet nobody has opened for a year goes.
  const prune=()=>{old.run(now()-365*DAY);used=size.get().n}
  let used=0
  prune()
  const windows=[[60000,perMinute,new Map()],[DAY,perDay,new Map()]]
  const starts=[0,0]
  function allowed(address){
    let ok=true
    windows.forEach(([length,limit,seen],i)=>{
      if(now()-starts[i]>=length){starts[i]=now();seen.clear()}
      const n=(seen.get(address)??0)+1
      if(seen.size<50000||seen.has(address))seen.set(address,n)
      else ok=false
      if(n>limit)ok=false
    })
    return ok
  }
  async function handle(path,req,res,send){
    const json=(code,data)=>send(code,JSON.stringify(data),'application/json')
    const fail=(code,error)=>json(code,{error})
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    const match=path.match(/^\/api\/snippets(?:\/([A-Za-z0-9]{12})(\/raw)?)?$/)
    if(!match)return fail(404,'No such snippet')
    const [,id,raw]=match
    if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers['sec-fetch-site']==='cross-site')return fail(403,'Share from the Playground')
    if(!id){
      if(req.method!=='POST')return fail(405,'POST required')
      if(req.headers['content-type']?.split(';')[0]!=='application/json')return fail(415,'Send application/json')
      let body=''
      req.setEncoding('utf8')
      // Escapes can take six characters for one.
      for await(const chunk of req){body+=chunk;if(body.length>MAX*12+1024)return fail(413,'Use up to 16,384 characters of code and of input')}
      let source,input
      try{({source,input=''}=JSON.parse(body))}catch{return fail(400,'Invalid JSON')}
      if(typeof source!=='string'||typeof input!=='string'||!source.trim())return fail(422,'Add some code to share')
      if(source.length>MAX||input.length>MAX)return fail(413,'Use up to 16,384 characters of code and of input')
      // The proxy in front adds the caller as the last entry. Earlier entries are the caller's own claim.
      const address=String(req.headers['x-forwarded-for']??'').split(',').pop().trim()||req.socket?.remoteAddress||'unknown'
      if(!allowed(address)){res.setHeader('Retry-After','60');return fail(429,'Too many links from here. Try again later.')}
      const bytes=Buffer.byteLength(source)+Buffer.byteLength(input)+200
      if(used+bytes>maxBytes){prune();if(used+bytes>maxBytes)return fail(507,'Sharing is full right now. Save the file instead.')}
      const name=id12(),key=randomBytes(24).toString('base64url')
      insert.run(name,source,input,digest(key),bytes,now(),now())
      used+=bytes
      return json(201,{id:name,url:origin+'/playground?s='+name,raw:origin+'/api/snippets/'+name+'/raw',key})
    }
    const row=find.get(id)
    if(!row)return fail(404,'No such snippet. It may have been deleted.')
    if(req.method==='DELETE'&&!raw){
      const key=/^Bearer (.+)$/.exec(req.headers.authorization??'')?.[1]??''
      if(!timingSafeEqual(digest(key),Buffer.from(row.key)))return fail(403,'Only the person who made this link can delete it')
      remove.run(id)
      used-=row.bytes
      return json(200,{deleted:id})
    }
    if(!['GET','HEAD'].includes(req.method))return fail(405,'GET or DELETE')
    if(now()-row.opened>DAY)touch.run(now(),id)
    if(raw)return send(200,row.source,'text/plain;charset=utf-8')
    return json(200,{id,source:row.source,input:row.input,created:new Date(row.created).toISOString()})
  }
  return {handle,prune}
}
// 12 letters and digits, about 71 bits: a link cannot be guessed.
function id12(){
  const set='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let out=''
  while(out.length<12)for(const byte of randomBytes(16))if(byte<248&&out.length<12)out+=set[byte%62]
  return out
}
