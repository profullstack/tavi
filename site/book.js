const form=document.querySelector('#book form')
const message=document.querySelector('#book output')
const submit=form.querySelector('button')
let download
form.addEventListener('submit',async event=>{
  event.preventDefault()
  if(!form.reportValidity())return
  const format=form.elements.format.value
  const label={pdf:'PDF',epub:'EPUB',html:'HTML',md:'Markdown',zip:'ZIP'}[format]
  const email=form.elements.email.value.trim()
  submit.disabled=true
  message.textContent='Preparing your '+label+'…'
  try{
    const response=await fetch('./api/cookbook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,format})})
    if(!response.ok||!response.headers.get('content-type')?.includes({pdf:'application/pdf',epub:'application/epub+zip',html:'text/html',md:'text/markdown',zip:'application/zip'}[format]))throw Error('The download service is unavailable. Please try again later.')
    const book=await response.blob()
    if(download)URL.revokeObjectURL(download)
    download=URL.createObjectURL(book)
    const link=document.createElement('a')
    link.href=download
    link.download='Tavi-Cookbook.'+format
    link.textContent='Download '+label+' again'
    message.replaceChildren(link)
    link.click()
    if(document.querySelector('#subscribe').checked){
      try{
        const res=await fetch('https://pit.world/api/subscribe',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,site:'profullstack.com'})})
        if(!res.ok||!(await res.json()).ok)throw Error()
        message.append(' · Check your inbox to confirm the newsletter.')
      }catch{message.append(' · Newsletter signup failed. Your download is ready.')}
    }
    document.querySelector('#subscribe').checked=false
  }catch(e){message.textContent=e.message}
  finally{submit.disabled=false}
})
