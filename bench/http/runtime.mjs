// Identical Node-compatible fixture server on Node.js, Bun and Deno.
// Only serve benchmark files and only on loopback.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
const [port,root]=process.argv.slice(2)
createServer(async (req,res)=>{
  const file=req.url==='/index.html'?'index.html':req.url==='/large.bin'?'large.bin':null
  if(!file){res.writeHead(404,{'Content-Length':'9'});res.end('Not found');return}
  try{
    const data=await readFile(join(root,file))
    res.writeHead(200,{'Content-Type':file==='index.html'?'text/html':'application/octet-stream','Content-Length':String(data.length)})
    res.end(data)
  }catch{res.writeHead(500,{'Content-Length':'0'});res.end()}
}).listen(Number(port),'127.0.0.1')
