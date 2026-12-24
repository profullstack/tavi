// Build static documentation from the same modules and measurements as the CLI release.
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {loadFull} from '../src/full.mjs'
import {resolve,join} from 'node:path'
import {helpers} from '../src/stl.mjs'
import {modules} from '../src/modules.mjs'
import {compile} from '../src/compiler.mjs'
import assert from 'node:assert/strict'
const dest=resolve(process.argv[2]||'out/site')
const read=name=>readFileSync(name,'utf8')
const json=name=>JSON.parse(read(name))
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const kits={js:'JavaScript',ts:'TypeScript',extension:'Browser extension',watch:'Apple Watch and Wear OS',charts:'Native charts',form:'Workshop form',app:'Full monorepo',ios:'iOS',android:'Android',desktop:'Desktop',pwa:'PWA',cli:'CLI',mcp:'MCP',c0mpute:'c0mpute'}
const names={stl:'prices.tavi',charts:'report.tavi','chart-input':'inspector.tavi',ui:'main2.tavi','css-tavi':'signup.tavi','footer-tavi':'site.tavi','cross-promo-tavi':'thanks.tavi','leaderboard-tavi':'packages/shared/main.tavi',cli:'my-cli/main.tavi',hqtui:'dashboard.tavi',mcp:'my-tools/main.tavi',c0mpute:'fleet/main.tavi'}
const modulesByName=new Map(modules.map(m=>[m.name,m]))
const median=a=>{
  const sorted=[...a].sort((a,b)=>a-b)
  assert.ok(sorted.length&&sorted.every(t=>Number.isFinite(t)&&t>0))
  const mid=Math.floor(sorted.length/2)
  return (sorted[mid]+sorted[sorted.length-mid-1])/2
}
const cases=json('bench/cli-results.json').cases
const scans=json('bench/results.json')
const titles={startup:'Tiny input',unicode:'UTF-8 text',logs:'Access logs',binary:'Binary data',count:'Line feeds',words:'Words'}
let fastest=0,plain=0,tuned=0
const rows=Object.entries(titles).map(([key,name])=>{
  const raw=cases[key]?.samples??scans.samples[key]
  const times=Object.fromEntries(Object.entries(raw).map(([lang,values])=>[lang,median(values)]))
  const rank=1+Object.values(times).filter(n=>n<times.Tavi).length
  if(rank===1)fastest++
  if(times.C/times.Tavi>=1.59)plain++
  if(times['Tuned C']/times.Tavi>=1.59)tuned++
  return {name,times,rank:rank+' / '+Object.keys(times).length}
})
const score='Tavi ranked first by median time in <strong>'+fastest+' of '+rows.length+'</strong> tests. It reached the 1.59× speed target against ordinary C in '+plain+' and against tuned C in '+tuned+'.'
function comparison(caption,languages){
  const body=rows.map(({name,times,rank})=>{
    const cells=languages.map(lang=>{
      assert.ok(times[lang]>0,'Missing '+lang+' measurement for '+name)
      return '<td>'+(times[lang]/1e6).toFixed(4)+'</td>'
    })
    return '<tr><th scope="row">'+name+'</th><td>'+rank+'</td>'+cells.join('')+'</tr>'
  })
  const heads=['Workload','Rank',...languages].map(k=>'<th scope="col">'+k+'</th>').join('')
  return '<div class="scroll" tabindex="0" role="region" aria-label="'+escape(caption)+'"><table><caption>'+escape(caption)+'</caption><thead><tr>'+heads+'</tr></thead><tbody>'+body.join('')+'</tbody></table></div>'
}
const versions=scans.versions
const table=comparison('Native Tavi and JavaScript · Node.js '+versions.node+' · Bun '+versions.bun+' · '+versions.deno,['Tavi','Node.js','Bun','Deno'])+
  comparison(scans.cpu+' · '+scans.platform,['Tavi','C','Tuned C','C++','Rust','Go','.NET','Java','Python'])
const http=json('bench/http-results.json')
const servers=['Tavi','Node.js','Bun','Deno']
const httpRows=Object.entries(http.cases).map(([label,{samples}])=>{
  const cells=servers.map(name=>'<td>'+Math.round(median(samples[name])).toLocaleString('en-US')+'</td>')
  return '<tr><th scope="row">'+escape(label)+'</th>'+cells.join('')+'</tr>'
})
const httpTable='<div class="scroll" tabindex="0" role="region" aria-label="HTTP requests per second"><table><caption>Requests per second · '+escape(http.cpu)+'</caption><thead><tr><th scope="col">Request</th>'+servers.map(name=>'<th scope="col">'+name+'</th>').join('')+'</tr></thead><tbody>'+httpRows.join('')+'</tbody></table></div>'
const starterList=Object.entries(kits).map(([key,name])=>{
  const folder={cli:'my-cli',mcp:'my-tools',c0mpute:'fleet'}[key]||'my-'+key
  return '<div><b>'+name+'</b><code>tavi new '+key+' '+folder+'</code><a download href="/starters/'+key+'.zip" aria-label="Download '+name+' ZIP">ZIP ↓</a></div>'
})
const packages=modules.map(m=>'<a href="/lib#'+m.name+'">'+m.name+'</a>')
const uiModule=modulesByName.get('ui')
const house=modulesByName.get('css-tavi')
const tags=values=>'<div class="packages">'+values.map(name=>'<code>'+name+'</code>').join(' ')+'</div>'
const jsBench=json('bench/js-results.json')
const jsRows=Object.keys(jsBench.cases['16']).map(name=>'<tr><th scope="row">'+escape(name)+'</th>'+['16','1048576'].map(size=>'<td>'+median(jsBench.cases[size][name]).toFixed(2)+'</td>').join('')+'</tr>').join('')
const jsTable='<div class="scroll"><table><caption>'+escape(jsBench.cpu+' · '+jsBench.platform+' · '+jsBench.versions.tavi+' · Node '+jsBench.versions.node+' · Bun '+jsBench.versions.bun+' · '+jsBench.versions.deno)+'</caption><thead><tr><th>Implementation</th><th>16 B</th><th>1 MiB</th></tr></thead><tbody>'+jsRows+'</tbody></table></div>'
let html=read('docs/index.html')
  .replace('<!--device-example-->','<pre data-label="packages/shared/main.ts">'+escape(read('examples/device.ts').trim())+'</pre>')
  .replace('<!--js-bench-->',jsTable)
  .replace('<!--form-example-->','<pre data-label="workshop.tavi">'+escape(uiModule.form.trim())+'</pre>')
  .replace('<!--stl-helpers-->',Object.entries(helpers).map(([title,names])=>'<h3>'+title+'</h3>'+tags(names.split(' ').concat(title==='Math'?['average']:[]))).join(''))
  .replace('<!--input-types-->',tags(uiModule.inputTypes))
  .replace('<!--css-themes-->',tags(house.themes)).replace('<!--css-corners-->',tags(house.corners)).replace('<!--css-input-modes-->',tags(house.inputModes))
  .replace('<!--leaderboard-version-->',modulesByName.get('leaderboard-tavi').upstream['@profullstack/leaderboard']).replace('<!--throttle-version-->',modulesByName.get('throttle-tavi').upstream['@profullstack/throttle'])
  .replace('<!--feature-links-->',modules.filter(m=>m.feature).map(m=>'<a href="/lib#'+m.name+'">'+m.name+'</a>').join(' · '))
  .replace('<!--feature-docs-->',modules.filter(m=>existsSync('modules/'+m.name+'/docs.html')).map(m=>read('modules/'+m.name+'/docs.html').trim()).join('\n'))
  .replace('<!--auth-version-->',modulesByName.get('auth-system-tavi').upstream['@profullstack/auth-system'])
  .replace('<!--promo-version-->',modulesByName.get('cross-promo-tavi').upstream['@profullstack/cross-promo']).replace('<!--promo-audiences-->',tags(modulesByName.get('cross-promo-tavi').audiences))
  .replace('<!--footer-version-->',modulesByName.get('footer-tavi').upstream['@profullstack/footer'])
  .replace('<!--css-version-->',house.upstream['@profullstack/css']).replace('<!--modern-css-version-->',house.upstream['@profullstack/modern-css'])
  .replace('<!--css-looks-->','<div class="scroll"><table><thead><tr><th>Group</th><th>Look</th><th>What it looks like</th></tr></thead><tbody>'+
    Object.entries(house.categories).flatMap(([group,looks])=>looks.map(look=>'<tr><td>'+escape(group)+'</td><th scope="row"><code>'+look+'</code></th><td>'+escape(house.looks[look])+'</td></tr>')).join('')+'</tbody></table></div>')
  .replace('<!--html-elements-->',tags(uiModule.elements.map(name=>name+'()')))
  .replaceAll('{{version}}',json('package.json').version)
  .replaceAll('{{count}}',modules.length)
  .replace('<!--kits-->','<div class="kits">'+starterList.join('')+'</div>')
  .replace('<!--modules-->','<div class="packages">'+packages.join('')+'</div>')
  .replace('<!--score-->',score).replace('<!--benchmarks-->',table).replace('<!--http-bench-->',httpTable)
  .replace(/<!--example:([\w-]+)-->/g,(_,key)=>'<pre data-label="'+names[key]+'">'+escape((key==='chart-input'?modulesByName.get('charts').live:modulesByName.get(key).example).trim())+'</pre>')
const links=[]
for(const [,id,group,title] of html.matchAll(/<section id="([^"]+)"(?: data-group="([^"]+)")?>\s*<h2>([^<]+)<\/h2>/g)){
  if(group)links.push('<p>'+group+'</p>')
  links.push('<a href="#'+id+'">'+title+'</a>')
}
html=html.replace('<!--contents-->',links.join('\n'))
assert.equal(links.filter(link=>link.startsWith('<a')).length,html.match(/<section /g).length)
const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
assert.equal(ids.length,new Set(ids).size)
for(const [,id] of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(id),id)
const blocks=[...html.matchAll(/<pre data-label="([a-z0-9\/-]+\.tavi)"[^>]*>([^<]+)<\/pre>/g)]
assert.ok(blocks.length>=9)
const ui=modulesByName.get('ui')
assert.ok(html.includes(escape(ui.example.trim())))
const reference=html.slice(html.indexOf('id="ui-controls"'),html.indexOf('id="ui-customize"'))
for(const name of ui.elements)assert.ok(html.includes('<code>'+name+'()</code>'))
for(const name of ui.exports.filter(name=>!ui.elements.includes(name)))assert.ok(reference.includes('<code>'+name+'('),name)
assert.ok(blocks.some(([,name])=>name==='goal.tavi'))
// Examples in the full-language section are loaded as files, so their imports of each other are checked too.
const full=html.indexOf('id="full-language"'),fullEnd=html.indexOf('</section>',full),scratch=mkdtempSync(join(tmpdir(),'tavi-docs-'))
try{
  const program=source=>source.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&')
  const larger=[]
  for(const {1:file,2:source,index} of blocks){
    if(index<full||index>fullEnd)compile(program(source))
    else{assert.ok(!larger.includes(file),file);larger.push(file);writeFileSync(join(scratch,file),program(source))}
  }
  assert.ok(larger.length>=8)
  for(const file of larger)loadFull(join(scratch,file))
}finally{rmSync(scratch,{recursive:true,force:true})}
assert.ok(!html.includes('<!--')&&!html.includes('{{'))
mkdirSync(join(dest,'docs'),{recursive:true})
writeFileSync(join(dest,'docs/index.html'),html)
console.log('Docs • '+blocks.length+' checked Tavi examples, '+Object.keys(kits).length+' starters, '+rows.length+' benchmarks')
