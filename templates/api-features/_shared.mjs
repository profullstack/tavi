// Helpers every server feature shares. tavi sync rewrites this file.
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'

export const json=(status,body,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store',...headers}})
export const refuse=(status,message)=>json(status,{error:{message,status}})
export const bearer=request=>/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')??'')?.[1]??null

// One SQLite file per feature under TAVI_DATA_DIR, using the SQLite built into Node.
// Without that directory the database lives in memory and a restart clears it.
export async function database(env,name){
  const {DatabaseSync}=await import('node:sqlite')
  if(!env.TAVI_DATA_DIR)return new DatabaseSync(':memory:')
  mkdirSync(env.TAVI_DATA_DIR,{recursive:true})
  const db=new DatabaseSync(join(env.TAVI_DATA_DIR,name+'.sqlite'))
  db.exec('PRAGMA journal_mode=WAL')
  return db
}

// A JSON object body, or a Response that says what was wrong with it.
export async function body(request){
  let value
  try{value=await request.json()}catch{return refuse(400,'The body is not valid JSON.')}
  return value&&typeof value==='object'&&!Array.isArray(value)?value:refuse(400,'Expected a JSON object.')
}
