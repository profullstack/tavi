// Opt-in reproducible JS runtime versions for developer runs and Linux CI.
// Only the child command sees the extra executables on its PATH.
import {tool} from '../src/js-tools.mjs'
import {chmodSync,existsSync} from 'node:fs'
import {join,dirname,delimiter} from 'node:path'
export function runtimeEnv(){
  if(process.platform!=='linux'||process.arch!=='x64')throw Error('Pinned runtimes require Linux x64. Use installed bun and deno on PATH on other platforms.')
  const dirs=[]
  for(const [pkg,bin] of [['@oven/bun-linux-x64','bun'],['@deno/linux-x64-glibc','deno']]){
    const dir=tool(pkg)
    const file=[join(dir,bin),join(dir,'bin',bin)].find(path=>existsSync(path))
    if(!file)throw Error('Missing '+bin+' in '+pkg)
    chmodSync(file,0o755)
    dirs.push(dirname(file))
  }
  return {...process.env,PATH:[...dirs,process.env.PATH].join(delimiter),DENO_NO_UPDATE_CHECK:'1'}
}
