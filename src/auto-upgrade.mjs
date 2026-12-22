// An installed Tavi keeps itself current. At most once a day a command starts a detached
// tavi upgrade --auto, which verifies and switches releases the way tavi upgrade does.
import {readdirSync,readlinkSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {spawn} from 'node:child_process'
const day=86400000
const release=/^[a-f0-9]{64}$/
const off=env=>(env.TAVI_NO_AUTO_UPGRADE??'0')!=='0'||Boolean(env.CI)
const launch=()=>spawn(process.execPath,[process.argv[1],'upgrade','--auto'],{detached:true,stdio:'ignore'}).unref()
export function autoUpgrade(root,command,start=launch,env=process.env){
  // Only the installer's layout, ~/.local/share/tavi/SHA256, upgrades itself. A clone never does.
  if(command==='upgrade'||off(env)||!release.test(basename(root)))return false
  const stamp=join(dirname(resolve(root)),'.upgrade-check')
  try{
    if(Date.now()-(statSync(stamp,{throwIfNoEntry:false})?.mtimeMs??0)<day)return false
    // Claim the check before starting it, so parallel commands start one.
    writeFileSync(stamp,'')
    start()
    return true
  }catch{return false}
}
// After a switch, remove releases that are neither the linked one nor the one still running.
export function prune(root,command){
  const base=dirname(resolve(root))
  const linked=basename(dirname(readlinkSync(command)))
  for(const name of readdirSync(base))
    if(release.test(name)&&name!==linked&&name!==basename(resolve(root)))rmSync(join(base,name),{recursive:true,force:true})
}
