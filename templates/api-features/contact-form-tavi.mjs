// The contact form feature: @profullstack/contact-form with @profullstack/form-guard in front of it
// and @profullstack/emailer sending each message through Resend. tavi sync rewrites this file.
// GET {path} is the page with the form. POST {path} checks the submission and sends the mail.
// Sending needs RESEND_API_KEY, CONTACT_TO and CONTACT_FROM. Set CONTACT_SECRET to 32 or more random
// characters to sign the form token. Without it the secret is kept in TAVI_DATA_DIR/contact-secret,
// or made fresh on every start when there is no data directory.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {refuse} from './_shared.mjs'
import {BASE_CSS,DEFAULT_QUESTIONS,createContactForm,escapeHtml,normalizeQuestions,renderForm,resolveGuard} from '../vendor/contact-form/src/index.js'

function secretFor(env){
  if(env.CONTACT_SECRET){
    if(env.CONTACT_SECRET.length<32)throw Error('Set CONTACT_SECRET to 32 or more random characters')
    return env.CONTACT_SECRET
  }
  const dir=env.TAVI_DATA_DIR
  if(!dir){
    console.warn('contact: no CONTACT_SECRET and no TAVI_DATA_DIR. Forms that are open when this process stops have to be loaded again.')
    return randomBytes(48).toString('base64url')
  }
  mkdirSync(dir,{recursive:true})
  const file=join(dir,'contact-secret')
  if(!existsSync(file))writeFileSync(file,randomBytes(48).toString('base64url'),{mode:0o600,flag:'wx'})
  return readFileSync(file,'utf8').trim()
}

// For testing. The emailer has no setting for another address: it always calls https://api.resend.com
// with the global fetch. With RESEND_API_URL set, this sends those requests, and no others, to that address.
function sendResendTo(address){
  let base
  try{base=new URL(address)}catch{throw Error('Set RESEND_API_URL to an http or https address')}
  if(!/^https?:$/.test(base.protocol))throw Error('Set RESEND_API_URL to an http or https address')
  const resend='https://api.resend.com',target=base.href.replace(/\/+$/,''),real=globalThis.fetch
  globalThis.fetch=(input,init)=>typeof input==='string'&&input.startsWith(resend+'/')?real(target+input.slice(resend.length),init):real(input,init)
  console.warn('contact: RESEND_API_URL is set. Mail requests go to that address and not to Resend.')
}

export default async function contactForm({options},config,env=process.env,shared={}){
  const path=options.path??'/contact',name=options.name??config.title
  if(!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(path))throw Error('Use a path such as "/contact" for contactForm')
  let minAgeMs
  if(env.CONTACT_MIN_FILL_MS){
    minAgeMs=Number(env.CONTACT_MIN_FILL_MS)
    if(!Number.isInteger(minAgeMs)||minAgeMs<0||minAgeMs>600000)throw Error('Set CONTACT_MIN_FILL_MS to a whole number of milliseconds from 0 to 600000')
  }
  // The package's own guard settings (five messages an hour for each address, the token required),
  // with our secret. The fill-time floor stays at the package default unless the test variable is set.
  const guard=resolveGuard({secret:secretFor(env),requireToken:true,...(minAgeMs===undefined?{}:{minAgeMs})},{binding:'tavi:'+path,brandTerms:[]})
  const questions=normalizeQuestions(DEFAULT_QUESTIONS)
  const missing=['RESEND_API_KEY','CONTACT_TO','CONTACT_FROM'].filter(key=>!env[key])
  let contact=null
  if(!missing.length){
    if(env.RESEND_API_URL)sendResendTo(env.RESEND_API_URL)
    contact=createContactForm({to:env.CONTACT_TO,from:env.CONTACT_FROM,site:name,questions,guard,action:path,redirect:path,
      subject:options.subject??'Message from the '+name+' contact form',
      emailerConfig:{resendApiKey:env.RESEND_API_KEY,defaultFrom:env.CONTACT_FROM}})
  }
  const page=async request=>{
    // A signed-in caller gets their address filled in. Whether accounts are on is read for each request.
    const user=shared.accounts?await shared.session(request):null
    const form=renderForm({questions,action:path,values:user?.email?{email:user.email}:undefined,
      guardHtml:guard.hiddenHTML(await guard.issue(),{className:'cf-hp'}),
      error:contact?contact.errorMessage(request.url)??undefined:'This form cannot send messages yet.',
      notice:contact?.sentMessage(request.url)??undefined})
    const title=escapeHtml('Contact '+name)
    const html='<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title>\n'+
      '<style>body{font-family:system-ui,sans-serif;line-height:1.5;margin:2rem auto;padding:0 1rem;max-width:40rem}input,textarea,select,button{font:inherit;padding:.4rem}\n'+BASE_CSS+'</style></head>\n'+
      '<body><main><h1>'+title+'</h1>\n'+form+'\n</main></body></html>\n'
    // The token in the page is for one visitor, so the page is never cached.
    return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store',
      'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}})
  }
  return {
    routes:[path],
    async handle(request){
      if(new URL(request.url).pathname!==path)return null
      if(request.method==='GET'||request.method==='HEAD')return page(request)
      if(request.method!=='POST')return refuse(405,'Use GET for the form and POST to send it.')
      if(!contact)return refuse(501,'This form cannot send messages yet. The server needs '+missing.join(', ')+'.')
      // The package checks the honeypot, the token and fill time, the rate limit and the answers, sends
      // the mail, and answers a form post with a 303 back to the page and a JSON post with JSON.
      return contact.POST(request)
    }
  }
}
