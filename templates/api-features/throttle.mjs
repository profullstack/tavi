// The throttle feature: @profullstack/throttle in front of every route.
// tavi sync rewrites this file. Going over is answered 429 with Retry-After. With
// X402_SITE_URL, CRAWL_PAY_TO and COINPAY_X402_KEY set it is a 402 crawl-pass offer instead.
import {createThrottle} from '../vendor/throttle/src/index.js'

async function gateway(env){
  const site=env.X402_SITE_URL,payTo=env.CRAWL_PAY_TO,apiKey=env.COINPAY_X402_KEY
  if(!site&&!payTo&&!apiKey)return null
  if(!site||!URL.canParse(site)||new URL(site).protocol!=='https:'||new URL(site).origin!==site)
    throw Error('Set X402_SITE_URL to a canonical HTTPS origin without a trailing slash')
  if(!/^0x[0-9a-f]{40}$/i.test(payTo??'')||/^0x0{40}$/i.test(payTo))throw Error('Set CRAWL_PAY_TO to a nonzero EVM address')
  if(!/^cp_live_\S+$/.test(apiKey??''))throw Error('Set COINPAY_X402_KEY to a scoped CoinPay key with payments:create')
  const {createGateway}=await import('../vendor/x402-gateway/src/index.js')
  return createGateway({siteUrl:site,coinpay:{apiKey},payTo,priceCents:Number(env.X402_PRICE_CENTS??100),checkout:false,botQuota:false,appPaths:false})
}

export default async function throttle({options,items},_config,env=process.env){
  const gate=await gateway(env)
  const limiter=createThrottle({limit:options.limit??100,windowSeconds:options.windowSeconds??60,...(options.headroom?{headroom:options.headroom}:{}),
    rules:[{path:'/health',open:true},...items.map(({path,limit})=>({path,limit}))],...(gate?{gateway:gate}:{})})
  return {first:true,handle:request=>limiter.handle(request)}
}
