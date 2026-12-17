// Loaded only when the operator selects an x402 mode.
import {createGateway} from './vendor/x402-gateway/src/index.js'
import {randomUUID} from 'node:crypto'

export function gateway(mode,env=process.env) {
  const preview=mode==='preview'
  const site=preview?'http://localhost':env.X402_SITE_URL
  const payTo=preview?'PREVIEW_ONLY':env.CRAWL_PAY_TO
  const apiKey=preview?randomUUID():env.COINPAY_X402_KEY
  const price=preview?'100':env.X402_PRICE_CENTS??'100'
  if(!preview){
    if(!site||!URL.canParse(site)||new URL(site).protocol!=='https:'||new URL(site).origin!==site)
      throw Error('Set X402_SITE_URL to a canonical HTTPS origin without a trailing slash')
    if(!/^0x[0-9a-f]{40}$/i.test(payTo??'')||/^0x0{40}$/i.test(payTo))throw Error('Set CRAWL_PAY_TO to a nonzero EVM address')
    if(!/^cp_live_\S+$/.test(apiKey??''))throw Error('Set COINPAY_X402_KEY to a scoped CoinPay key with payments:create')
    if(!/^[1-9]\d{0,8}$/.test(price))throw Error('Set X402_PRICE_CENTS to positive whole cents (up to 9 digits)')
  }
  let gate
  return async(req,res)=>{
    const siteUrl=preview?site+':'+req.socket.localPort:site
    gate??=createGateway({
      siteUrl,coinpay:{apiKey},payTo,priceCents:Number(price),
      checkout:false,botQuota:false,appPaths:false,
      // No remote calls or real payment destination during local development.
      ...(preview?{fetch:async()=>{throw Error('Preview is offline')},powerKeys:false}:{})
    })
    const headers=new Headers()
    for(const [key,value] of Object.entries(req.headers)){
      if(key==='forwarded'||key.startsWith('x-forwarded-')||key==='cf-connecting-ip'||key==='x-real-ip')continue
      headers.set(key,String(value))
    }
    headers.set('host',new URL(siteUrl).host)
    headers.set('x-real-ip',req.socket.remoteAddress)
    // Only headers and URL are needed for x402. Preserve the stream for the origin.
    const request=new Request(siteUrl+req.url,{method:req.method,headers})
    if(preview){
      res.setHeader('X-Tavi-X402','preview')
      if(headers.has('payment-signature')||headers.has('x-payment')){
        res.writeHead(400,{'cache-control':'no-store'})
        res.end('Preview does not accept payments.\n')
        return true
      }
    }
    const reply=await gate.handle(request)
    if(!reply){
      for(const key of ['x-crawl-pass','x-payment','payment-signature'])delete req.headers[key]
      return false
    }
    for(const [name,value] of reply.headers)if(name!=='set-cookie')res.setHeader(name,value)
    const cookies=reply.headers.getSetCookie()
    if(cookies.length)res.setHeader('set-cookie',cookies)
    res.setHeader('Cache-Control','private, no-store')
    res.statusCode=reply.status
    res.end(req.method==='HEAD'?undefined:Buffer.from(await reply.arrayBuffer()))
    return true
  }
}
