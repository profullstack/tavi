// A standalone c0mpute site. Relative URLs also work under /s/<id>/.
import {cpSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
const dest='out/library/'
mkdirSync(dest,{recursive:true})
for(const name of ['modules','starters','starter','app/icon192.png','fonts','tools.css','design.css','modules.mjs','modules.json','compiler.mjs','wasm.mjs','playground.js','tavi.zip','tavi-cli.tar.gz','install.sh','tavi.bundle','SHA256SUMS']){
  if(name==='modules')rmSync(dest+name,{recursive:true,force:true})
  cpSync('out/site/'+name,dest+name,{recursive:true})
}
for(const [file,out] of [['lib/index.html','index.html'],['playground/index.html','playground.html'],['lib.js','lib.js']]){
  const html=readFileSync('out/site/'+file,'utf8')
    .replaceAll('href="/lib"','href="./"').replaceAll('href="/playground"','href="./playground.html"')
    .replaceAll("'/playground?","'./playground.html?").replaceAll("'/modules/","'./modules/")
    .replaceAll('href="/','href="./').replaceAll('src="/','src="./')
  writeFileSync(dest+out,html)
}
