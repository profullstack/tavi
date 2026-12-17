import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,rmSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
const bin=resolve('tavi'),dir=mkdtempSync(join(tmpdir(),'tavi-starters-'))
const invoke=(command,args,input='')=>execFileSync(command,args,{cwd:dir,encoding:'utf8',stdio:'pipe',input,timeout:30000})
const cli=(...args)=>invoke(bin,args)
try{
  for(const kind of ['cli','mcp']){
    cli('new',kind,kind)
    const source=join(dir,kind,'main.tavi')
    assert.throws(()=>cli('new',kind,kind))
    assert.match(readFileSync(source,'utf8'),/import/)
    cli('check',source)
    const cfg=JSON.parse(readFileSync(join(dir,kind,'tavi.json')))
    assert.equal(cfg.dependencies[kind],'0.1.0')
  }
  cli('install','cli','mcp')
  cli('install')
  const sample='Words: 2\nBytes: 10\n'
  assert.equal(cli('run','cli/main.tavi','--','Hello','Tavi'),sample)
  cli('build','cli/main.tavi')
  const app=join(dir,'out',process.platform==='win32'?'app.exe':'app')
  assert.equal(invoke(app,['Hello','Tavi']),sample)
  assert.equal(invoke(app,[],'Hello Tavi'),sample)
  assert.match(invoke(app,['--help']),/--file/)
  assert.match(invoke(app,['--version']),/Built with Tavi/)
  assert.equal(invoke(app,['--','-v']),'Words: 1\nBytes: 2\n')
  writeFileSync(join(dir,'sample.txt'),'a\n🌎\n')
  assert.equal(invoke(app,['--file','sample.txt']),'Words: 2\nBytes: 7\n')
  assert.throws(()=>invoke(app,['--file']))
  assert.throws(()=>invoke(app,['--bad']))
  const config=JSON.parse(readFileSync(join(dir,'mcp/mcp.json')))
  const server=config.mcpServers.mcp
  assert.equal(server.command,'tavi')
  const args=server.args
  assert.equal(cli(...args,'--call','count_words','--input','hi world').trim(),'2')
  assert.equal(JSON.parse(cli(...args,'--list')).length,2)
  const messages=['initialize','notifications/initialized','ping','tools/list','tools/call','tools/call','tools/call','tools/call','unknown'].map((method,id)=>
    JSON.stringify({jsonrpc:'2.0',method,id:id===1?undefined:id,params:{name:id===6?'missing':id===5?'count_bytes':'count_words',arguments:{input:id===7?1:'hi! 🌎'}}}))
  const replies=invoke(bin,args,messages.join('\n')+'\n').trim().split('\n').map(l=>JSON.parse(l))
  assert.deepEqual(replies.map(r=>r.id),[0,2,3,4,5,6,7,8])
  assert.deepEqual(replies[2].result.tools.map(t=>t.name),['count_words','count_bytes'])
  assert.equal(replies[3].result.content[0].text,'2')
  assert.equal(replies[4].result.content[0].text,'8')
  assert.equal(replies[5].result.isError,true)
  assert.equal(replies[6].result.isError,true)
  assert.equal(replies[7].error.code,-32601)
  for(const src of ['const x = await readArgs()','tool("bad","test",1)','import {tool} from "mcp" tool("a","a",1) tool("a","b",2)']){
    writeFileSync(join(dir,'bad.tavi'),src)
    assert.throws(()=>cli('check','bad.tavi'))
  }
  console.log('PASS • CLI and MCP starters, native arguments, stdin, files, schemas and stdio tool calls')
}finally{rmSync(dir,{recursive:true,force:true})}
