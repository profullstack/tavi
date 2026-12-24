// A standalone c0mpute site. Relative URLs also work under /s/<id>/.
import {cpSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
const dest='out/library/'
mkdirSync(dest,{recursive:true})
for(const name of ['docs.css','docs.js','modules','starters','starter','forms','charts','examples','app/icon192.png','fonts','tools.css','design.css','modules.mjs','modules.json','compiler.mjs','footer.mjs','promo.mjs','stl.mjs','wasm.mjs','playground.js','tavi.zip','tavi-cli.tar.gz','install.sh','tavi.bundle','SHA256SUMS']){
  if(name==='modules')rmSync(dest+name,{recursive:true,force:true})
  cpSync('out/site/'+name,dest+name,{recursive:true})
}
for(const [file,out] of [['docs/index.html','docs.html'],['lib/index.html','index.html'],['playground/index.html','playground.html'],['lib.js','lib.js']]){
  const html=readFileSync('out/site/'+file,'utf8')
    .replaceAll('href="/docs"','href="./docs.html"')
    .replaceAll('href="/lib#','href="./index.html#').replaceAll('href="/playground?','href="./playground.html?')
    .replaceAll('href="/showcase"','href="https://tavi.pit.world/showcase"').replaceAll('href="/#','href="https://tavi.pit.world/#').replaceAll('href="/examples/','href="https://tavi.pit.world/examples/')
    .replaceAll('href="/http-results.json"','href="https://tavi.pit.world/http-results.json"').replaceAll('href="/?compare=js#bench"','href="https://tavi.pit.world/?compare=js#bench"')
    .replaceAll('href="/results.json"','href="https://tavi.pit.world/results.json"').replaceAll('href="/cli-results.json"','href="https://tavi.pit.world/cli-results.json"')
    .replaceAll('href="/lib"','href="./"').replaceAll('href="/playground"','href="./playground.html"')
    .replaceAll("'/charts/","'./charts/").replaceAll("'/starters/","'./starters/").replaceAll("'/docs#","'./docs.html#").replaceAll("'/examples/","'./examples/")
    .replaceAll("'/playground?","'./playground.html?").replaceAll("'/modules/","'./modules/")
    .replaceAll('href="/','href="./').replaceAll('src="/','src="./')
  writeFileSync(dest+out,html)
}
