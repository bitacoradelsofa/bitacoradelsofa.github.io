/* Bitácora del Sofá: todo guardado en el dispositivo para usarla sin wifi */
const APP='bs-app-v2',MEDIA='bs-media';
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const keyOf=r=>{const u=new URL(r.url);u.hash='';if(r.mode==='navigate'||/\/(media|vosk)\//.test(u.pathname)||!/[?&]v=/.test(u.search))u.search='';return u.href};
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==location.origin)return;
 if(/\/(media|vosk)\//.test(u.pathname)){e.respondWith(media(r));return}
 
 e.respondWith(app(r))});
async function app(r){const k=keyOf(r),c=await caches.open(APP);
 /* siempre preguntamos a GitHub si hay versión nueva (no-cache = revalidar, barato) */
 let nr;try{nr=r.mode==='navigate'?new Request(r.url,{cache:'no-cache',credentials:'same-origin'}):new Request(r,{cache:'no-cache'})}catch(e){nr=r}
 const net=fetch(nr).then(res=>{if(res.ok&&res.status===200)c.put(k,res.clone());return res});
 const cached=await c.match(k)||(r.mode==='navigate'&&r.destination!=='iframe'?await c.match(new URL('./',self.registration.scope).href)||await c.match(new URL('index.html',self.registration.scope).href):null);
 if(!cached)return net;
 /* con datos lentos no esperamos: si la red tarda más de 3 s, tiramos de lo guardado */
 return Promise.race([net.catch(()=>cached),new Promise(res=>setTimeout(()=>res(cached),3000))])}
async function media(r){const k=keyOf(r),c=await caches.open(MEDIA),m=await c.match(k),range=r.headers.get('range');
 if(!m){if(range)return fetch(r);const res=await fetch(r);if(res.ok&&res.status===200)c.put(k,res.clone());return res}
 if(!range)return m;
 const b=await m.blob(),mm=/bytes=(\d*)-(\d*)/.exec(range)||[];let s=mm[1]?+mm[1]:0,en=mm[2]?+mm[2]:b.size-1;
 if(!mm[1]&&mm[2]){s=Math.max(0,b.size-+mm[2]);en=b.size-1}en=Math.min(en,b.size-1);
 return new Response(b.slice(s,en+1),{status:206,headers:{'Content-Range':`bytes ${s}-${en}/${b.size}`,'Content-Length':String(en-s+1),'Content-Type':m.headers.get('Content-Type')||'application/octet-stream','Accept-Ranges':'bytes'}})}
