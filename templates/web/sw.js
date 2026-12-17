const prefix='tavi-'+self.registration.scope+'-'
const cache=prefix+'__VERSION__'
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(['./','./index.html','./view.js','./app.json','./app.wasm','./app.webmanifest','./icon192.png','./icon512.png'])).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))
   e.respondWith(caches.open(cache).then(async c=>(await c.match(e.request))||fetch(e.request)))
})
