// Verified tool archives are cached per user. No package manager, lifecycle
// scripts, PATH shims, or dependencies installed in the user's project.
import {execFileSync} from 'node:child_process'
import {homedir} from 'node:os'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync} from 'node:fs'
import {join,dirname,resolve,basename} from 'node:path'
import {createHash} from 'node:crypto'
const lock=JSON.parse(readFileSync(new URL('./js-tools.json',import.meta.url)))
const cache=resolve(process.env.TAVI_CACHE_DIR||join(process.env.XDG_CACHE_HOME||join(homedir(),'.cache'),'tavi'),'js-v1')
export function tool(name){
  if(!Object.hasOwn(lock,name))throw Error('No pinned build tool for '+name)
  const [version,hash]=lock[name]
  const dest=join(cache,name+'-'+version+'-'+createHash('sha256').update(hash).digest('hex').slice(0,12))
  if(existsSync(dest))return dest
  if(process.env.TAVI_OFFLINE==='1')throw Error('Offline cache missing '+name+'. Run '+(name.startsWith('@deno/')||name.startsWith('@oven/')?'tavi bench --with-runtimes':'tavi setup js')+' while connected.')
  mkdirSync(dirname(dest),{recursive:true,mode:0o700})
  const tmp=mkdtempSync(join(dirname(dest),'.fetch-'))
  try{
    const archive=join(tmp,'pkg.tar.gz'),url='https://registry.npmjs.org/'+name+'/-/'+basename(name)+'-'+version+'.tgz'
    console.error('Caching '+name+'@'+version)
    execFileSync('curl',['-fsSL','--proto','=https','--proto-redir','=https','--retry','2','--max-time','120',url,'-o',archive],{stdio:'inherit'})
    if(createHash('sha512').update(readFileSync(archive)).digest('base64')!==hash)throw Error('Archive checksum failed for '+name)
    const folder=join(tmp,'package-files')
    mkdirSync(folder)
    execFileSync('tar',['-xzf',archive,'--strip-components=1','-C',folder])
    try{renameSync(folder,dest)}catch(e){if(!existsSync(dest))throw e}
    return dest
  }finally{rmSync(tmp,{recursive:true,force:true})}
}
export const bundler=()=>join(tool('@esbuild/'+process.platform+'-'+process.arch),process.platform==='win32'?'esbuild.exe':'bin/esbuild')
export function setup(){
  bundler()
  for(const name of ['postject','typescript','@types/node','undici-types'])tool(name)
  console.log('JS and TypeScript build tools ready.')
}
