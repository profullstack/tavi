// The checkout feature: @profullstack/checkout as one page where a buyer picks a plan and pays through CoinPay.
// tavi sync rewrites this file. Prices come from the program in whole cents and are worked out here,
// so nothing the browser sends decides what is charged. Set COINPAY_API_KEY to the CoinPay API key of the
// business. Without it the page still shows and paying answers 501.
// This server does not learn that an order was paid. See the docs for what the seller has to do.
import {readFileSync} from 'node:fs'
import {json,refuse} from './_shared.mjs'
import {createCheckout,coinpay,css,escapeHtml,money} from '../vendor/checkout/src/index.js'

const TOP=100000000
const slug=name=>name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
const text=(body,type)=>new Response(body,{status:200,headers:{'content-type':type,'cache-control':'no-cache','x-content-type-options':'nosniff'}})
// The page script is an ES module that imports ./core.js, so both files are served beside each other.
const source=name=>readFileSync(new URL('../vendor/checkout/src/'+name,import.meta.url),'utf8')

export default async function checkout({options={},items={}},config,env=process.env,shared={}){
  const base=options.path??'/checkout'
  if(!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(base)||base.endsWith('/'))throw Error('checkout: Use a path such as "/checkout".')
  const currency=options.currency??'USD'
  if(!/^[A-Z]{3}$/.test(currency))throw Error('checkout: Use a three letter currency code such as "USD".')
  const seller=String(options.name??config.title??'Checkout').trim().slice(0,80)||'Checkout'
  const entries=Object.entries(items??{})
  if(!entries.length)throw Error('checkout: List at least one plan and its price in cents, such as {Starter: 900}.')
  const plans=[]
  for(const [name,cents] of entries){
    const id=slug(name)
    if(!id||name.length>60)throw Error('checkout: Give each plan a name of 1 to 60 characters with a letter or a digit in it.')
    if(id==='custom')throw Error('checkout: The plan name '+name+' is reserved by the checkout package. Use another name.')
    if(plans.some(p=>p.id===id))throw Error('checkout: Two plans are both called '+name+' once capitals and punctuation are dropped. Rename one.')
    if(!Number.isInteger(cents)||cents<1||cents>TOP)throw Error('checkout: The price of '+name+' must be a whole number of cents from 1 to '+TOP+', such as 2900.')
    plans.push({id,name,cents})
  }
  // The public address, when the owner set one: the buyer comes back to it from the payment page.
  let home=null
  if(env.TAVI_PUBLIC_URL){
    try{home=new URL(env.TAVI_PUBLIC_URL)}catch{throw Error('checkout: TAVI_PUBLIC_URL is not an address such as https://example.com.')}
  }
  // COINPAY_BASE_URL points at another CoinPay: a self-hosted one, or a stand-in for a test.
  let coinpayBase
  if(env.COINPAY_BASE_URL){
    try{coinpayBase=new URL(env.COINPAY_BASE_URL)}catch{coinpayBase=null}
    if(!coinpayBase||!/^https?:$/.test(coinpayBase.protocol))throw Error('checkout: COINPAY_BASE_URL is not an address such as https://coinpayportal.com.')
  }
  const shop=createCheckout({
    site:home?.host??'',
    siteUrl:home?.origin,
    currency,
    title:seller,
    subtitle:'Choose a plan.',
    optionsLabel:'Plan',
    action:base,
    page:base,
    // The package takes prices in currency units and turns them back into the same whole cents.
    options:plans.map(p=>({id:p.id,name:p.name,price:p.cents/100})),
    pay:coinpay({
      apiKey:()=>env.COINPAY_API_KEY,
      ...(coinpayBase?{base:coinpayBase.href}:{}),
      ...(home?{successUrl:home.origin+base+'?paid=1',cancelUrl:home.origin+base}:{}),
      // A signed-in buyer's account id also rides in the metadata that CoinPay sends back on its webhook.
      metadata:order=>order.account.guest?{}:{account_id:order.account.id},
      fetch:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(15000)})
    }),
    // The package's own message can carry what CoinPay answered. Keep the log to the fact.
    onError:()=>console.error('checkout: CoinPay did not open a payment page.')
  })
  const listing={name:seller,currency,path:base,plans:plans.map(p=>({id:p.id,name:p.name,cents:p.cents,price:money(p.cents,{currency}),link:base+'?plan='+p.id}))}
  const page=(query,account)=>{
    const notes=query.get('paid')==='1'?['You are back from the payment page. The seller confirms your order once the payment is verified.']:[]
    return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
      '<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex"><title>Checkout: '+escapeHtml(seller)+'</title>'+
      '<link rel="stylesheet" href="'+base+'/checkout.css"><style>body{margin:0;font-family:system-ui,sans-serif}</style></head><body><main>'+
      shop.html({query,account,notes})+'</main><script type="module" src="'+base+'/browser.js"></script></body></html>\n'
  }
  return {
    async handle(request){
      const url=new URL(request.url),path=url.pathname
      if(path!==base&&!path.startsWith(base+'/'))return null
      const rest=path.slice(base.length),read=request.method==='GET'||request.method==='HEAD'
      if(read&&rest==='/plans.json')return json(200,listing)
      if(read&&rest==='/checkout.css')return text(css,'text/css; charset=utf-8')
      if(read&&(rest==='/browser.js'||rest==='/core.js'))return text(source(rest.slice(1)),'text/javascript; charset=utf-8')
      if(rest!=='')return refuse(404,'Not found. Try GET '+base+' or GET '+base+'/plans.json.')
      if(!read&&request.method!=='POST')return refuse(405,'Use GET to see the page and POST to pay.')
      // Who is buying comes from the auth feature when the program has one, never from the link or the form.
      const user=shared.accounts?await shared.session(request):null
      const account=user?{id:String(user.id),email:user.email||''}:null
      if(read)return new Response(page(url.searchParams,account),{status:200,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}})
      if(!env.COINPAY_API_KEY)return refuse(501,'Payments are not set up. The owner has to set COINPAY_API_KEY to the CoinPay API key of the business.')
      // The package checks the selection, prices it from the plans above and answers 303 to the payment page.
      return shop.POST(request,{account})
    }
  }
}
