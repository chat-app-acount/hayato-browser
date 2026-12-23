const CACHE="hayato-browser-v282b";
const SHELL=["./","./index.html","./styles.css?v=2.8.2","./app.js?v=2.8.2","./manifest.webmanifest","./icon.svg"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);
 if(u.origin!==self.location.origin||e.request.method!=="GET")return;
 const shell=/\/(index\.html|app\.js|styles\.css)?$/.test(u.pathname);
 e.respondWith(caches.match(e.request).then(hit=>{
  const net=fetch(e.request).then(res=>{const cp=res.clone();
   caches.open(CACHE).then(c=>c.put(e.request,cp)).catch(()=>{});return res;})
   .catch(()=>hit||caches.match("./index.html"));
  return shell?net:(hit||net);}));});
