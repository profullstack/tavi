// Browsers keep a script for up to an hour, so a new page could run with an old script and its new buttons
// would do nothing. Give each script and stylesheet the site's pages load an address of its own per release.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
export function stamp(dest){
  const assets=readdirSync(dest).filter(name=>/\.(js|mjs|css)$/.test(name)).sort()
  const strip=text=>text.replace(/(\.(?:js|mjs|css))\?v=[0-9a-f]{12}/g,'$1')
  const hash=createHash('sha256')
  for(const name of assets)hash.update(name+'\0'+strip(readFileSync(join(dest,name),'utf8'))+'\0')
  const version=hash.digest('hex').slice(0,12)
  const known=new Set(assets)
  const add=(all,before,path,name,after)=>known.has(name)?before+path+name+'?v='+version+after:all
  for(const name of assets.filter(name=>!name.endsWith('.css'))){
    const text=strip(readFileSync(join(dest,name),'utf8'))
    writeFileSync(join(dest,name),text.replace(/(\bfrom\s*['"]|\bimport\s*\(?\s*['"])(\.?\/)([\w.-]+)(['"])/g,add))
  }
  for(const page of ['index.html','docs/index.html','lib/index.html','playground/index.html','showcase/index.html']){
    if(!existsSync(join(dest,page)))continue
    const text=strip(readFileSync(join(dest,page),'utf8'))
    writeFileSync(join(dest,page),text.replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=")((?:\.?\/)?)([\w.-]+)(")/g,add))
  }
  return version
}
if(import.meta.main)console.log('Assets • v='+stamp(process.argv[2]))
