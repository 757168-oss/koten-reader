const SCOPE=new URL(self.registration.scope).pathname;
const VERSION='935c03e4de4b2ba4';
const ASSETS='shirube-assets:'+SCOPE+':'+VERSION;
const DATA='shirube-work-data-v1:'+SCOPE;
const FILES=['./','assets/app.js','assets/app.css','assets/bootstrap.js','assets/learner-storage.js','assets/student-data.js'].map(path=>{const url=new URL(path,self.registration.scope);if(path.startsWith('assets/'))url.searchParams.set('v',VERSION);return url.href;});
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(ASSETS);await cache.addAll(FILES.map(url=>new Request(url,{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('shirube-assets:'+SCOPE+':')&&key!==ASSETS)await caches.delete(key);await self.clients.claim();})()));
async function networkFirst(request,cacheName){
 const cache=await caches.open(cacheName),cached=await cache.match(request),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),cached?1800:20000);
 try{const response=await fetch(request,{cache:'no-cache',signal:controller.signal});if(response.ok)await cache.put(request,response.clone());if(response.status>=500&&cached)return cached;return response;}catch(error){if(cached)return cached;throw error;}finally{clearTimeout(timer);}
}
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);if(request.method!=='GET'||url.origin!==location.origin)return;
 if(FILES.includes(url.href)&&request.mode!=='navigate'){event.respondWith((async()=>{const cache=await caches.open(ASSETS);return await cache.match(request)||fetch(request);})());return;}
 if(request.mode==='navigate'&&[SCOPE,SCOPE+'index.html'].includes(url.pathname)){event.respondWith((async()=>{const canonical=new Request(new URL('./',self.registration.scope));return networkFirst(canonical,ASSETS);})());return;}
 if(url.pathname.startsWith(SCOPE+'works/')&&url.pathname.endsWith('.json'))event.respondWith(networkFirst(request,DATA));
});
