import {createKit} from './app-kit.mjs'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join,basename} from 'node:path'
import {modules} from './modules.mjs'

export function starter(type,args){
  const types=['app','js','ts','form','charts','ios','android','desktop','kde','gnome','xfce','pwa','api','extension','watch','cli','mcp','c0mpute']
  if(type==='--list')return console.log(types.join('\n'))
  if(!(types.includes(type)||type==='ui')||args.length>1)throw Error('Usage: tavi new '+types.join('|')+' [NEW_DIRECTORY]')
  const name=args[0]??'my-'+type
  if(!name||name.startsWith('-'))throw Error('Choose a new directory')
  const dir=resolve(name),pkg=modules.find(m=>m.name===type)
  if(!['cli','mcp','c0mpute'].includes(type))return createKit(type,dir)
  const config={name:basename(dir),version:'0.1.0',dependencies:{[type]:pkg.version}}
  const save=(filename,value)=>writeFileSync(join(dir,filename),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n',{flag:'wx'})
  // Exclusive directory creation also protects existing symlinks and projects.
  mkdirSync(dir)
  save('main.tavi',pkg.example)
  save('tavi.json',config)
  save('.gitignore','out/\n.tavi/\n')
  if(type==='c0mpute'){
    save('sample.json',{nodes:[{class:'gpu:nvidia',cores:16,ram_bytes:34359738368,gateway:'https://gateway.example'},{class:'cpu',cores:4,ram_bytes:8589934592,gateway:null}]})
    const commands=['tavi -m c0mpute nodes --from sample.json --run main.tavi','tavi -m c0mpute nodes --run main.tavi','tavi -m c0mpute nodes --json > snapshot.json','tavi -m c0mpute nodes --from snapshot.json --tsv']
    save('README.md','# c0mpute with Tavi\n\nInstall Tavi 0.2.4 or newer. The first command runs offline and reports 2 workers, 1 GPU worker and 1 gateway. Live reads use curl and the public https://c0mpute.com/api/nodes endpoint. Compiling main.tavi uses a C11 compiler.\n\n~~~sh\n'+commands.join('\n')+'\n~~~\n\nEach TSV row ends in LF and contains GPU (G or -), gateway (A or -), core count and RAM bytes. Unknown quantities become zero. Only feed this format to the counters.\n\nFor Git, CI, hosting, apps, storage or job operations, install the official c0mpute CLI and use your existing login. Try tavi -m c0mpute git --help. Account commands can incur charges.\n')
    return console.log('Created '+dir+'\nRun inside that directory:\n'+commands[0])
  }
  const commands=type==='cli'
    ? ['tavi run main.tavi -- Hello Tavi','tavi build main.tavi','./out/app --help','./out/app Hello Tavi']
    : ['tavi mcp main.tavi --list','tavi mcp main.tavi --call count_words --input "Hello Tavi"','tavi mcp main.tavi']
  let notes=type==='cli'
    ? 'Use --file PATH, pass text after --, pipe input, or run without arguments to enter a line. Build needs a C11 compiler. The executable does not need Node.js.'
    : 'The final command starts a local stdio server and waits for a client. Each tool accepts a single string named input. Copy the mcpServers entry from mcp.json into your client configuration. Update the absolute source path if you move this directory. The client must have tavi on its PATH.'
  if(type==='mcp')save('mcp.json',{mcpServers:{[basename(dir)]:{command:'tavi',args:['mcp',join(dir,'main.tavi')]}}})
  save('README.md','# Tavi '+type.toUpperCase()+' starter\n\n~~~sh\n'+commands.join('\n')+'\n~~~\n\n'+notes+'\n')
  console.log('Created '+dir+'\nRun inside that directory:\n'+commands.join('\n'))
}
