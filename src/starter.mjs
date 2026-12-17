import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join,basename} from 'node:path'
import {modules} from './modules.mjs'

export function starter(type,args){
  if(!['cli','mcp'].includes(type)||args.length>1)throw Error('Usage: tavi new cli|mcp [NEW_DIRECTORY]')
  const name=args[0]??'my-'+type
  if(!name||name.startsWith('-'))throw Error('Choose a new directory')
  const dir=resolve(name),pkg=modules.find(m=>m.name===type)
  const config={name:basename(dir),version:'0.1.0',dependencies:{[type]:pkg.version}}
  const save=(filename,value)=>writeFileSync(join(dir,filename),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n',{flag:'wx'})
  // Exclusive directory creation also protects existing symlinks and projects.
  mkdirSync(dir)
  save('main.tavi',pkg.example)
  save('tavi.json',config)
  save('.gitignore','out/\n.tavi/\n')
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
