// tavi publish: send a starter's package to a store with that store's own upload tool.
// Credentials come from the environment. Only loaded for this command.
import {existsSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {sync} from './app-kit.mjs'

// Upload tools are pinned to a major version because they run with store credentials.
export const stores={
  chrome:{name:'Chrome Web Store',target:'extension',folder:'apps/extension',
    env:['EXTENSION_ID','PUBLISHER_ID','CLIENT_ID','CLIENT_SECRET','REFRESH_TOKEN'],
    command:(dir,opts)=>['npx','--yes','chrome-webstore-upload-cli@4',...(opts.upload?['upload']:[]),'--source',dir]},
  firefox:{name:'Firefox Add-ons',target:'extension',folder:'apps/extension',
    env:['WEB_EXT_API_KEY','WEB_EXT_API_SECRET'],
    command:(dir,opts)=>['npx','--yes','web-ext@10','sign','--channel',opts.unlisted?'unlisted':'listed','--source-dir',dir,'--artifacts-dir',join(opts.root,'out/firefox')]}
}
const usage='Usage: tavi publish chrome|firefox [DIRECTORY] [--dry-run] [--upload-only] [--unlisted]\n'+
  '  chrome   Chrome Web Store. Needs '+stores.chrome.env.join(', ')+'. --upload-only uploads a draft without publishing.\n'+
  '  firefox  addons.mozilla.org. Needs '+stores.firefox.env.join(', ')+'. --unlisted signs for self-distribution.\n'+
  'Google Play and the App Store are not supported yet. Those uploads need your signing keys and, for Apple, a Mac.'

export async function publish(store,args,env=process.env){
  if(!store||['help','--help','-h'].includes(store))return console.log(usage)
  const spec=stores[store]
  if(!spec)throw Error(usage)
  const opts={root:resolve('.')}
  for(const flag of args){
    if(flag==='--dry-run')opts.dry=true
    else if(flag==='--upload-only'&&store==='chrome')opts.upload=true
    else if(flag==='--unlisted'&&store==='firefox')opts.unlisted=true
    else if(!flag.startsWith('-')&&!opts.given){opts.given=true;opts.root=resolve(flag)}
    else throw Error(usage)
  }
  const config=join(opts.root,'tavi.json')
  const targets=existsSync(config)?JSON.parse(readFileSync(config,'utf8')).targets:null
  if(!Array.isArray(targets)||!targets.includes(spec.target))
    throw Error(spec.name+' needs a project with the '+spec.target+' target. Create one with tavi new '+spec.target+' NAME.')
  // Publish what the source says now, not what was generated last.
  await sync(opts.root)
  const command=spec.command(join(opts.root,spec.folder),opts)
  if(opts.dry){
    console.log(command.join(' '))
    const missing=spec.env.filter(name=>!env[name])
    console.log(missing.length?'Set before publishing: '+missing.join(', '):'Credentials found: '+spec.env.join(', '))
    return
  }
  const missing=spec.env.filter(name=>!env[name])
  if(missing.length)throw Error('Set '+missing.join(', ')+' to publish to the '+spec.name+'. Use --dry-run to see the command.')
  const r=spawnSync(command[0],command.slice(1),{stdio:'inherit',env})
  if(r.error?.code==='ENOENT')throw Error('npx was not found. Install Node.js with npm.')
  if(r.error)throw r.error
  process.exitCode=r.status??1
}
