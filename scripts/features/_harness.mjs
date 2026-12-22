// Start the API target of a throwaway project with a given program, for a feature's test.
import {execFileSync,spawn} from 'node:child_process'
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'

export async function withServer(program,env,use){
  const root=mkdtempSync(join(tmpdir(),'tavi-feature-'))
  let child
  try{
    execFileSync(resolve('tavi'),['new','api','app'],{cwd:root,stdio:'pipe'})
    writeFileSync(join(root,'app/packages/shared/main.tavi'),program)
    execFileSync(resolve('tavi'),['sync'],{cwd:join(root,'app'),stdio:'pipe'})
    const api=join(root,'app/apps/api')
    const start=async()=>{
      child=spawn(process.execPath,['server.mjs'],{cwd:api,env:{...process.env,PORT:'0',TAVI_DATA_DIR:join(root,'data'),...env},stdio:['ignore','pipe','inherit']})
      const [line]=await once(child.stdout,'data')
      return /http:\/\/[\d.]+:\d+/.exec(String(line))[0]
    }
    const stop=async()=>{if(child&&child.exitCode===null){child.kill();await once(child,'exit')}}
    const server={url:await start(),api,data:join(root,'data'),
      get:(path,headers={})=>fetch(server.url+path,{headers}),
      post:(path,body,headers={})=>fetch(server.url+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)}),
      async restart(){await stop();server.url=await start()}}
    await use(server)
    await stop()
  }finally{
    child?.kill()
    rmSync(root,{recursive:true,force:true})
  }
}
