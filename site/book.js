const form=document.querySelector('#book form')
const message=document.querySelector('#book output')
const submit=form.querySelector('button')
let download
form.addEventListener('submit',async event=>{
  event.preventDefault()
  if(!form.reportValidity())return
  const email=form.elements.email.value.trim()
  submit.disabled=true
  message.textContent='Preparing your PDF…'
  try{
    const response=await fetch('./api/cookbook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email})})
    if(!response.ok||!response.headers.get('content-type')?.includes('application/pdf'))throw Error('The download service is unavailable. Please try again later.')
    const book=await response.blob()
    if(download)URL.revokeObjectURL(download)
    download=URL.createObjectURL(book)
    const link=document.createElement('a')
    link.href=download
    link.download='Tavi-Cookbook.pdf'
    link.textContent='Download your cookbook ↓'
    message.replaceChildren(link)
    link.click()
    if(document.querySelector('#subscribe').checked){
      try{
        const res=await fetch('https://pit.world/api/subscribe',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,site:'profullstack.com'})})
        if(!res.ok||!(await res.json()).ok)throw Error()
        message.append(' · Check your inbox to confirm the newsletter.')
      }catch{message.append(' · Newsletter signup failed. Your download is ready.')}
    }
    form.reset()
  }catch(e){message.textContent=e.message}
  finally{submit.disabled=false}
})
