// tavi share FILE: put one file behind an anonymous, unlisted Playground link.
import {readFileSync} from 'node:fs'
export async function share(file,args){
  const usage='Usage: tavi share FILE [--input TEXT] | tavi share --delete ID KEY'
  const site=process.env.TAVI_SHARE_ORIGIN||'https://tavi.pit.world'
  const call=async(path,options)=>{
    const response=await fetch(site+'/api/snippets'+path,{...options,signal:AbortSignal.timeout(20000)})
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw Error(data.error||'Sharing failed ('+response.status+')')
    return data
  }
  if(file==='--delete'){
    if(args.length!==2)throw Error(usage)
    await call('/'+encodeURIComponent(args[0]),{method:'DELETE',headers:{authorization:'Bearer '+args[1]}})
    console.log('Deleted '+args[0])
    return
  }
  if(!file||file.startsWith('-')||(args.length&&(args.length!==2||args[0]!=='--input')))throw Error(usage)
  const made=await call('',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({source:readFileSync(file,'utf8'),input:args[1]??''})})
  console.log(made.url)
  console.error('Anyone with this link can read the code.\nRaw text: '+made.raw+'\nDelete it: tavi share --delete '+made.id+' '+made.key)
}
