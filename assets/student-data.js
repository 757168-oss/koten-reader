export async function readStudentJSON(url,{cacheStorage=globalThis.caches,fetcher=globalThis.fetch,base=globalThis.document?.baseURI}={}){
 const absolute=new URL(url,base),scope=new URL('.',base).pathname;
 let cache,cached;try{cache=await cacheStorage?.open('shirube-work-data-v1:'+scope);cached=await cache?.match(absolute.href);}catch{}
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),cached?1800:20000);
 try{
  const response=await fetcher(absolute.href,{cache:'no-cache',signal:controller.signal});
  if(!response.ok){if(response.status>=500&&cached)return cached.json();throw Error(response.status===404?'この教材は公開されていません。先生から案内されたURLを確認してください。':'教材を読み込めませんでした。');}
  const data=await response.clone().json();try{await cache?.put(absolute.href,response.clone());}catch{}
  return data;
 }catch(error){if(cached&&(!error.message?.includes('公開されていません'))){return cached.json();}throw error;}
 finally{clearTimeout(timer);}
}

export function prepareOffline(){
 if(!('serviceWorker' in navigator)||location.pathname.startsWith('/preview/'))return;
 navigator.serviceWorker.register(new URL('sw.js',document.baseURI),{scope:new URL('.',document.baseURI).pathname}).catch(()=>{});
}
