const $=s=>document.querySelector(s)
async function start(){
  const config=await (await fetch('./app.json')).json()
  const {instance:{exports:app}}=await WebAssembly.instantiate(await (await fetch('./app.wasm')).arrayBuffer())
  document.title=$('#title').textContent=config.title
  const fields=config.labels.map(label=>{
    const card=document.createElement('article'),number=document.createElement('strong')
    card.append(label,number);$('section').append(card)
    return number
  })
  const input=$('textarea')
  if(config.prompt)$('#prompt').firstChild.nodeValue=config.prompt
  if(!config.labels.length)$('section').textContent='Add a print statement to display a result.'
  if(!config.input) $('#prompt').hidden=$('#clear').hidden=true
  async function run(read){
    const data=new TextEncoder().encode(await read())
    const more=data.byteLength+1024-app.memory.buffer.byteLength
    if(more>0) app.memory.grow(Math.ceil(more/65536))
    new Uint8Array(app.memory.buffer,1024).set(data)
    app.evaluate(data.length)
    const values=new Float64Array(app.memory.buffer,0,fields.length)
    fields.forEach((f,i)=>f.textContent=config.textFields?.[i]?input.value:values[i].toLocaleString(undefined,{maximumSignificantDigits:15}))
  }
  input.oninput=()=>run(()=>input.value)
  $('#clear').onclick=()=>{input.value='';input.oninput();input.focus()}
  await input.oninput()
  if('serviceWorker' in navigator){
    await navigator.serviceWorker.register('./sw.js')
    await navigator.serviceWorker.ready
    $('#status').textContent='Offline ready'
  }
}
start().catch(e=>$('#status').textContent=e.message)
