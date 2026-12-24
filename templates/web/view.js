const $=s=>document.querySelector(s)
async function start(){
  const config=await (await fetch('./app.json')).json()
  if(config.ui?.page){
    document.open()
    document.write(config.ui.page)
    document.close()
    if('serviceWorker' in navigator)await navigator.serviceWorker.register('./sw.js')
    return
  }
  // A full-language program is a JavaScript module that fills this page itself.
  if(config.full)return import('./app.mjs')
  const {instance:{exports:app}}=await WebAssembly.instantiate(await (await fetch('./app.wasm')).arrayBuffer())
  const ui=config.ui||{}
  document.title=$('#title').textContent=config.title
  $('#subtitle').textContent=ui.subtitle||''
  const input=$('#input')
  $('#prompt').textContent=ui.input||config.prompt||'Type or paste text'
  $('#clear').textContent=ui.clearButton||'Clear'
  $('#clear').hidden=!!ui.input&&!ui.clearButton
  if(!config.input)$('#controls').hidden=input.hidden=true
  const plots=ui.charts?(await import('./chart-view.mjs')).mountCharts($('section'),ui.charts):null
  const fields=config.labels.slice(0,config.metrics??config.labels.length).map((label,i)=>{
    const card=document.createElement('article'),number=document.createElement('strong')
    card.append(label,number)
    let bar
    if(config.bars?.[i]){
      card.className='bar'
      bar=document.createElement('progress')
      bar.max=100;bar.setAttribute('aria-label',label);card.append(bar)
    }
    $('section').append(card)
    return {number,bar}
  })
  if(!fields.length&&!plots)$('section').textContent='Add a print statement to display a result.'
  function render(){
    const data=new TextEncoder().encode(input.value)
    const more=data.byteLength+1024-app.memory.buffer.byteLength
    if(more>0)app.memory.grow(Math.ceil(more/65536))
    new Uint8Array(app.memory.buffer,1024).set(data)
    app.evaluate(data.length)
    const values=new Float64Array(app.memory.buffer,0,config.labels.length)
    plots?.draw(values)
    fields.forEach(({number,bar},i)=>{
      if(bar)bar.value=Number.isFinite(values[i])?Math.max(0,Math.min(100,values[i])):0
      number.textContent=config.textFields[i]?input.value:values[i].toLocaleString(undefined,bar?{maximumFractionDigits:2}:{maximumSignificantDigits:15})+(bar?'%':'')
    })
  }
  function replace(text){input.value=text;render();input.focus()}
  input.oninput=render
  $('#clear').onclick=()=>replace('')
  if(ui.sampleButton){
    $('#sample').hidden=false
    $('#sample').textContent=ui.sampleButton
    $('#sample').onclick=()=>replace(ui.sample)
  }
  render()
  $('#status').textContent='Ready'
  // A browser extension page loads from the package, so it needs no service worker.
  if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
    await navigator.serviceWorker.register('./sw.js')
    await navigator.serviceWorker.ready
    $('#status').textContent='Offline ready'
  }
}
start().catch(e=>$('#status').textContent=e.message)
