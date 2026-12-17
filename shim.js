/* Bitácora del Sofá · capa de compatibilidad fuera de Claude (GitHub Pages)
   Sustituye claude.use('dictation'|'sample'|'tts'|'room') por:
   - dictado: Web Speech API del navegador
   - IA: Google Gemini (clave del usuario, guardada solo en este navegador)
   - voz: speechSynthesis del navegador
   - sala: MQTT público por WebSocket, con mensajes cifrados (AES-GCM) con la clave del QR */
(function(){
if(window.claude&&window.claude.use)return;
const BS=window.BS={};
/* ---------- sala (MQTT cifrado) ---------- */
const BROKERS=['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt','wss://test.mosquitto.org:8081'];
const qs=new URLSearchParams(location.search);if(qs.get('broker'))BROKERS.unshift(qs.get('broker'));
const rnd=n=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return a};
const b64=u=>btoa(String.fromCharCode(...u)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
function hashParams(){const h=new URLSearchParams(location.hash.slice(1));return{r:h.get('r'),k:h.get('k'),p:h.get('p')}}
function getRoom(){let {r,k}=hashParams();if(r&&k&&/^[A-Z0-9]{6}$/.test(r)){try{localStorage.setItem('bs_room',JSON.stringify({r,k}))}catch(e){}return{r,k,fromLink:true}}
 try{const s=JSON.parse(localStorage.getItem('bs_room')||'null');if(s&&s.r&&s.k)return s}catch(e){}
 const AB='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';r=[...rnd(6)].map(x=>AB[x%AB.length]).join('');k=b64(rnd(16));try{localStorage.setItem('bs_room',JSON.stringify({r,k}))}catch(e){}return{r,k}}
/* ---------- sin wifi: guardar en el dispositivo, app instalable, unirse por QR desde la app ---------- */
(function(){
 const MOB=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const SA=(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;
 BS.standalone=SA;BS.mobile=MOB;
 if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').catch(()=>{});
 try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
 setTimeout(()=>{try{BS.off.core()}catch(e){}},6000);
 const C='bs-media',abs=p=>new URL(p,location.href.split('#')[0].split('?')[0]).href;
 BS.off={
  list:async()=>{let r;try{r=await fetch('files.json',{cache:'no-store'})}catch(e){r=await caches.match(abs('files.json'))}return r.json()},
  status:async(filter)=>{let L=await BS.off.list();if(filter)L=L.filter(x=>filter.test(x[0]));const c=await caches.open(C);let have=0,tot=0,n=0;for(const [p,s] of L){tot+=s;if(await c.match(abs(p))){have+=s;n++}}return{have,tot,n,all:L.length}},
  core:async()=>{const c=await caches.open('bs-app-v2');const here=location.href.split('#')[0].split('?')[0];const L=[here,abs('./'),abs('index.html'),abs('shim.js'),abs('mqtt.min.js'),abs('qrcode.js'),abs('config.js'),abs('jsqr.js'),abs('lame.min.js'),abs('clipw.js'),abs('mp4-muxer.js'),abs('manifest.webmanifest'),abs('icon-180.png'),abs('icon-192.png'),abs('icon-512.png'),abs('files.json'),...[...document.scripts].map(x=>x.src).filter(x=>x&&x.startsWith(location.origin))];
   for(const u of [...new Set(L)]){try{const r=await fetch(u,{cache:'no-store'});if(r.ok&&r.status===200)await c.put(u,r)}catch(e){}}},
  download:async(onP,filter,stop)=>{await BS.off.core();let L=await BS.off.list();if(filter)L=L.filter(x=>filter.test(x[0]));const c=await caches.open(C);let have=0,tot=0;L.forEach(x=>tot+=x[1]);
   for(const [p,s] of L){if(stop&&stop())return false;const u=abs(p);if(!(await c.match(u))){let ok=false;for(let t=0;t<3&&!ok;t++){try{const r=await fetch(u,{cache:'no-store'});if(r.ok&&r.status===200){await c.put(u,r);ok=true}}catch(e){await new Promise(z=>setTimeout(z,1500))}}if(!ok)throw new Error('No se pudo bajar '+p)}have+=s;onP&&onP(have,tot)}return true},
  /* el oído: se guarda la primera vez y luego se usa sin datos */
  model:async()=>{const u=abs('vosk/model.tar.gz');try{const c=await caches.open(C);let m=await c.match(u);if(!m){const r=await fetch(u);if(!r.ok)throw 0;await c.put(u,r.clone());m=r}return URL.createObjectURL(await m.blob())}catch(e){return 'vosk/model.tar.gz'}}};
 /* móvil: recuerda a qué sala y como quién se unió; desde la app de inicio entra solo */
 const h=new URLSearchParams(location.hash.slice(1));
 if(h.get('r')&&h.get('k')&&h.get('p')!=null){try{localStorage.setItem('bs_join',JSON.stringify({r:h.get('r'),k:h.get('k'),p:h.get('p')}))}catch(e){}}
 else if(MOB&&SA&&!h.get('r')){let j=null;try{j=JSON.parse(localStorage.getItem('bs_join')||'null')}catch(e){}
  if(j&&j.r&&j.k&&j.p!=null)history.replaceState(null,'',location.pathname+location.search+'#r='+j.r+'&k='+j.k+'&p='+j.p);else BS.needJoin=true}
 BS.forgetJoin=()=>{try{localStorage.removeItem('bs_join')}catch(e){}};
 /* lector de QR propio (la app de inicio no puede abrir enlaces de la cámara del iPhone) */
 BS.scan=()=>new Promise(res=>{const ov=document.createElement('div');ov.style.cssText='position:fixed;inset:0;z-index:99999;background:#0b0705;color:#f3e4cf;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;font:16px system-ui;text-align:center;padding:20px';
  ov.innerHTML='<div style="font-size:20px;font-weight:700">📷 Apunta al QR del ordenador</div><video playsinline muted style="width:min(86vw,420px);aspect-ratio:1;object-fit:cover;border-radius:18px;border:3px solid #ff8c3a"></video><div class="st" style="opacity:.75">En el ordenador: 📱 Conectar móvil</div><button style="font:600 16px system-ui;padding:12px 22px;border-radius:14px;border:0;background:#3a2a20;color:#f3e4cf">Cancelar</button>';
  document.body.appendChild(ov);const v=ov.querySelector('video');let st=null,done=false;const end=x=>{if(done)return;done=true;try{st&&st.getTracks().forEach(t=>t.stop())}catch(e){}ov.remove();res(x)};ov.querySelector('button').onclick=()=>end(null);
  const lib=window.jsQR?Promise.resolve():new Promise((a,b)=>{const s=document.createElement('script');s.src='jsqr.js';s.onload=a;s.onerror=b;document.head.appendChild(s)});
  Promise.all([lib,navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false})]).then(([_,s])=>{st=s;v.srcObject=s;v.play();const cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true});
   const tick=()=>{if(done)return;if(v.videoWidth){const w=480,hh=Math.round(480*v.videoHeight/v.videoWidth);cv.width=w;cv.height=hh;cx.drawImage(v,0,0,w,hh);const q=jsQR(cx.getImageData(0,0,w,hh).data,w,hh,{inversionAttempts:'dontInvert'});
    if(q&&/[#&]r=[A-Z0-9]{6}&k=/.test(q.data)){if(navigator.vibrate)navigator.vibrate(60);end(q.data);return}}requestAnimationFrame(tick)};tick()}).catch(()=>{ov.querySelector('.st').textContent='No puedo abrir la cámara: dale permiso en Ajustes → Safari → Cámara';});});
 BS.joinFrom=url=>{const i=url.indexOf('#');if(i<0)return;const hh=new URLSearchParams(url.slice(i+1));if(!hh.get('r'))return;try{localStorage.setItem('bs_join',JSON.stringify({r:hh.get('r'),k:hh.get('k'),p:hh.get('p')}))}catch(e){}location.replace(location.pathname+location.search+url.slice(i));setTimeout(()=>location.reload(),50)};
})();

BS.room=getRoom();BS.role=hashParams().p;
BS.newRoom=()=>{try{localStorage.removeItem('bs_room')}catch(e){}history.replaceState(null,'',location.pathname);location.reload()};
BS.joinUrl=p=>location.origin+location.pathname+'#r='+BS.room.r+'&k='+BS.room.k+(p!=null?'&p='+p:'');
let keyP=null;const keyGet=()=>keyP||(keyP=crypto.subtle.importKey('raw',unb64(BS.room.k),'AES-GCM',false,['encrypt','decrypt']));
async function enc(o){const iv=rnd(12),k=await keyGet(),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(JSON.stringify(o))));const out=new Uint8Array(12+c.length);out.set(iv);out.set(c,12);return out}
async function dec(u){try{const k=await keyGet(),p=await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12)},k,u.slice(12));return JSON.parse(new TextDecoder().decode(p))}catch(e){return null}}
const ME=b64(rnd(6));let cli=null,ready=null;const subs={},peers={};let myPres={},peerCb=null;const base=()=>'bitacoradelsofa/v1/'+BS.room.r+'/';
function connect(){if(ready)return ready;ready=new Promise(res=>{if(!window.mqtt){res(null);return}let i=0;const tryOne=()=>{if(i>=BROKERS.length){res(null);return}const url=BROKERS[i++];let done=false;
  const c=mqtt.connect(url,{clientId:'bs_'+ME+'_'+Math.random().toString(16).slice(2,6),connectTimeout:15000,reconnectPeriod:3000,clean:true,will:{topic:base()+'pres/'+ME,payload:new Uint8Array(0),retain:true,qos:0}});
  const t=setTimeout(()=>{if(!done){done=true;try{c.end(true)}catch(e){}tryOne()}},16000);
  c.on('connect',()=>{if(done&&cli!==c)return;done=true;clearTimeout(t);cli=c;BS.broker=url;c.subscribe(base()+'#',{qos:0});pushPres();res(c)});
  c.on('message',async(topic,msg)=>{const rest=topic.slice(base().length);if(rest.startsWith('pres/')){const id=rest.slice(5);if(id===ME)return;if(!msg||!msg.length){delete peers[id]}else{const d=await dec(new Uint8Array(msg));if(d)peers[id]=d}peerCb&&peerCb(Object.entries(peers).map(([id,p])=>({id,presence:p})));return}
   if(!rest.startsWith('ev/'))return;const d=await dec(new Uint8Array(msg));if(!d||d.from===ME)return;(subs[rest.slice(3)]||[]).forEach(f=>{try{f(d.data,d)}catch(e){}})});
  c.on('error',()=>{});};tryOne()});return ready}
async function pushPres(){if(!cli)return;cli.publish(base()+'pres/'+ME,await enc(myPres),{retain:true,qos:0})}
BS.connected=()=>!!cli;
const room={emit:async(topic,data)=>{await connect();if(!cli)return;cli.publish(base()+'ev/'+topic,await enc({from:ME,data,t:Date.now()}),{qos:0})},
 on:(topic,fn)=>{(subs[topic]=subs[topic]||[]).push(fn);connect()},
 presence:p=>{myPres=Object.assign({},myPres,p);connect().then(pushPres)},
 onPeers:fn=>{peerCb=fn;connect()}};
addEventListener('pagehide',()=>{try{if(cli)cli.publish(base()+'pres/'+ME,new Uint8Array(0),{retain:true,qos:0})}catch(e){}});
/* ---------- dictado (Web Speech API) ---------- */
function makeDict(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return null;let rec=null,want=false,cbP=()=>{},cbF=()=>{},cbS=()=>{},state='idle',lastReason='stopped';
 const setState=(s,reason)=>{if(state===s)return;state=s;cbS({state:s,reason})};
 const mk=()=>{rec=new SR();rec.lang='es-ES';rec.continuous=true;rec.interimResults=true;rec.maxAlternatives=1;
  rec.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i];if(r.isFinal)cbF({text:r[0].transcript.trim()});else interim+=r[0].transcript}if(interim)cbP({text:interim.trim()})};
  rec.onerror=e=>{lastReason=e.error==='not-allowed'||e.error==='service-not-allowed'?'not_granted':(e.error||'error');if(lastReason==='not_granted')want=false};
  rec.onend=()=>{if(want&&lastReason!=='not_granted'){try{rec.start();return}catch(e){}}setState('idle',want?lastReason:'viewer_stopped');want=false};
  rec.onstart=()=>{lastReason='stopped';setState('listening')}};
 return{engine:'web',onPartial:f=>cbP=f,onFinal:f=>cbF=f,onState:f=>cbS=f,
  start:()=>new Promise((res,rej)=>{try{if(!rec)mk();want=true;rec.start();res()}catch(e){if(String(e).includes('already'))res();else rej({code:'dismissed',message:String(e)})}}),
  stop:()=>new Promise(res=>{want=false;try{rec&&rec.stop()}catch(e){}setTimeout(res,300)})}}
/* ---------- IA (Gemini) ---------- */
const GK='bs_gkey';BS.gkey=()=>{try{return localStorage.getItem(GK)||window.BS_GEMINI_KEY||''}catch(e){return window.BS_GEMINI_KEY||''}};BS.setGkey=k=>{try{localStorage.setItem(GK,k.trim())}catch(e){}};
/* el modelo ligero primero: responde en <1 s; los gordos a veces no contestan nunca (probado) */
const MODELS={complex:['gemini-flash-lite-latest','gemini-3.5-flash-lite','gemini-flash-latest','gemini-3.8-flash','gemini-3.5-flash'],default:['gemini-flash-lite-latest','gemini-3.5-flash-lite','gemini-flash-latest','gemini-3.8-flash'],quick:['gemini-flash-lite-latest','gemini-3.5-flash-lite','gemini-flash-latest','gemini-3.8-flash']};
const bad={};function sample(){const key=BS.gkey();if(!key)return null;
 const call=async(input,opts={},json)=>{const key=BS.gkey();const msgs=typeof input==='string'?[{role:'user',content:input}]:input;
  const body={contents:msgs.map(x=>({role:x.role==='assistant'?'model':'user',parts:[{text:x.content}]})),generationConfig:{temperature:.9,maxOutputTokens:opts.modelTier==='complex'?24000:4096}};
  if(json)body.generationConfig.responseMimeType='application/json';let list=(MODELS[opts.modelTier]||MODELS.default).filter(m=>!(bad[m]>Date.now()));if(!list.length)list=MODELS[opts.modelTier]||MODELS.default;let last=null;
  for(const m of list){if(opts.signal&&opts.signal.aborted)throw{code:'aborted'};const stream=opts.onText&&!json;const url=`https://generativelanguage.googleapis.com/v1beta/models/${m}:${stream?'streamGenerateContent?alt=sse&':'generateContent?'}key=${encodeURIComponent(key)}`;
   /* cada intento con su propio reloj: si no contesta a tiempo, al siguiente modelo */
   const ac=new AbortController(),onAb=()=>ac.abort();if(opts.signal)opts.signal.addEventListener('abort',onAb,{once:true});let tmo=null,timedOut=false;const arm=ms=>{clearTimeout(tmo);tmo=setTimeout(()=>{timedOut=true;ac.abort()},ms)};
   arm(stream?12000:30000);
   try{
    let r;try{r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:ac.signal})}catch(e){if(opts.signal&&opts.signal.aborted)throw{code:'aborted'};if(timedOut){bad[m]=Date.now()+600000;last={code:'timeout',message:'Gemini no contesta'}}else last={code:'offline',message:'Sin conexión'};continue}
    if(r.status===404){bad[m]=Date.now()+864e5;continue}if(r.status===503||r.status===500){bad[m]=Date.now()+90000;last={code:'busy',message:'Gemini ocupado'};continue}if(r.status===429){const t=await r.text().catch(()=>'');if(/PerDay/i.test(t)){const d=+((t.match(/retryDelay"?\s*:\s*"?(\d+)s/)||[])[1]||0);bad[m]=Date.now()+(d?d*1000:6*36e5);last={code:'quota_day',message:'Se ha acabado el cupo gratis de hoy',until:bad[m]};continue}bad[m]=Date.now()+90000;last={code:'rate_limited',message:'Gemini: límite gratis alcanzado'};continue}
    if(r.status===400||r.status===403){const t=await r.text().catch(()=>'');if(/API key|API_KEY|permission/i.test(t))throw{code:'badkey',message:'La clave de IA no vale'};last={code:'error',message:'Gemini '+r.status};continue}
    if(!r.ok){last={code:'error',message:'Gemini '+r.status};continue}
    const txt=j=>((j.candidates||[])[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('');
    if(stream){const rd=r.body.getReader(),td=new TextDecoder();let buf='',text='';arm(25000);
     try{for(;;){const {done,value}=await rd.read();if(done)break;arm(text?30000:25000);buf+=td.decode(value,{stream:true});let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line.startsWith('data:'))continue;try{const d=txt(JSON.parse(line.slice(5)));if(d){text+=d;opts.onText({text,delta:d})}}catch(e){}}}}
     catch(e){if(opts.signal&&opts.signal.aborted)throw{code:'aborted',text};if(!text){bad[m]=Date.now()+600000;last={code:'timeout',message:'Gemini se ha quedado callado'};continue}return{text,truncated:true,model:m}}
     if(!text){last={code:'error',message:'Respuesta vacía'};continue}return{text,truncated:false,model:m}}
    const j=await r.json();const t=txt(j);if(!t){last={code:'error',message:'Respuesta vacía'};continue}return{text:t,truncated:false,model:m}}
   finally{clearTimeout(tmo);if(opts.signal)opts.signal.removeEventListener('abort',onAb)}}
  throw last||{code:'error',message:'Gemini no responde'}};
 const s=(input,opts)=>call(input,opts,false);
 s.json=async(input,opts={})=>{const r=await call(input,opts,true);let t=r.text.trim().replace(/^```(?:json)?/,'').replace(/```$/,'');try{return JSON.parse(t)}catch(e){const m=t.match(/\{[\s\S]*\}/);if(m)return JSON.parse(m[0]);throw{code:'error',message:'JSON'}}};
 s.limits=async()=>({images:false});return s}
/* ---------- voz (speechSynthesis) ---------- */
BS.ttsMode=()=>'ia';BS.setTts=m=>{try{localStorage.setItem('bs_tts',m)}catch(e){}};
function makeTts(){if(!window.speechSynthesis&&!BS.gkey())return null;let voice=null;const pickV=()=>{if(!window.speechSynthesis)return;const vs=speechSynthesis.getVoices().filter(v=>/^es/i.test(v.lang));const es=vs.filter(v=>/es-ES/i.test(v.lang)),male=/pablo|jorge|[aá]lvaro|diego|enrique|juan|carlos|ra[uú]l|male|hombre/i;voice=es.find(v=>male.test(v.name)&&/natural|neural|online|google/i.test(v.name))||es.find(v=>male.test(v.name))||es.find(v=>/natural|neural|online|google/i.test(v.name))||es[0]||vs[0]||null;BS.localVoice=voice?voice.name:''};pickV();if(window.speechSynthesis)speechSynthesis.onvoiceschanged=pickV;
 const local=t=>new Promise(res=>{try{const u=new SpeechSynthesisUtterance(String(t));u.lang='es-ES';if(voice)u.voice=voice;u.rate=.98;u.pitch=.9;u.onend=res;u.onerror=res;speechSynthesis.speak(u);setTimeout(res,Math.min(30000,2000+String(t).length*110))}catch(e){res()}});
 let gOff=0;const gem=async t=>{const key=BS.gkey();if(!key||Date.now()<gOff)return false;for(const m of ['gemini-2.5-flash-preview-tts','gemini-3.1-flash-tts-preview','gemini-3.8-flash-tts']){if(bad[m]>Date.now())continue;try{const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:String(t)}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{languageCode:'es-ES',voiceConfig:{prebuiltVoiceConfig:{voiceName:'Charon'}}}}})});
   if(!r.ok){bad[m]=Date.now()+(r.status===404?864e5:r.status===429?3600000:120000);continue}const j=await r.json();const part=((j.candidates||[])[0]?.content?.parts||[]).find(p=>p.inlineData);if(!part)continue;const raw=Uint8Array.from(atob(part.inlineData.data),c=>c.charCodeAt(0));let mime=part.inlineData.mimeType||'audio/wav';let blob;
   if(/L16|pcm/i.test(mime)){const rate=+(mime.match(/rate=(\d+)/)||[0,24000])[1];const h=new DataView(new ArrayBuffer(44));const w=(o,s)=>[...s].forEach((c,i)=>h.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');h.setUint32(4,36+raw.length,true);w(8,'WAVE');w(12,'fmt ');h.setUint32(16,16,true);h.setUint16(20,1,true);h.setUint16(22,1,true);h.setUint32(24,rate,true);h.setUint32(28,rate*2,true);h.setUint16(32,2,true);h.setUint16(34,16,true);w(36,'data');h.setUint32(40,raw.length,true);blob=new Blob([h.buffer,raw],{type:'audio/wav'})}else blob=new Blob([raw],{type:mime});
   const a=new Audio(URL.createObjectURL(blob));await new Promise(res=>{a.onended=res;a.onerror=res;a.play().catch(res)});return true}catch(e){}}gOff=Date.now()+120000;return false};
 return{speak:async t=>{if(BS.ttsMode()!=='local'&&await gem(t))return;if(window.speechSynthesis)await local(t)}}}
/* ---------- Groq (Whisper large-v3-turbo): el oído bueno, gratis ---------- */
BS.qkey=()=>{try{return localStorage.getItem('bs_groq')||''}catch(e){return''}};BS.setQkey=k=>{try{localStorage.setItem('bs_groq',k)}catch(e){}};
BS.qPrompt=()=>{let n=['Chaves','Isra'];try{const s=JSON.parse(localStorage.getItem('bitacora-sofa-v1')||'{}');if(Array.isArray(s.names)&&s.names.length===2)n=s.names}catch(e){}return n[0]+', '+n[1]+', jefe. Bua, me renta biende. Nah.'};
const qNorm=t=>String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zñ0-9 ]/g,' ').split(/\s+/).filter(Boolean);
const qEcho=t=>{const w=qNorm(t),P=new Set(qNorm(BS.qPrompt()).concat(['y','e','oye','dos','colegas','charlando','de','noche','en','el','sofa']));return !w.length||w.every(x=>P.has(x))};
let lameP=null;const loadLame=()=>lameP||(lameP=new Promise((res,rej)=>{if(window.lamejs)return res();const s=document.createElement('script');s.src='lame.min.js';s.onload=res;s.onerror=()=>{lameP=null;rej()};document.head.appendChild(s)}));
function toMp3(parts){let mx=0;parts.forEach(p=>{for(let i=0;i<p.length;i++){const a=Math.abs(p[i]);if(a>mx)mx=a}});const g=mx>0?Math.min(10,.9/mx):1;
 const enc=new lamejs.Mp3Encoder(1,16000,32),out=[];
 for(const p of parts){const s=new Int16Array(p.length);for(let i=0;i<p.length;i++){const v=Math.max(-1,Math.min(1,p[i]*g));s[i]=v<0?v*32768:v*32767}for(let i=0;i<s.length;i+=1152){const b=enc.encodeBuffer(s.subarray(i,i+1152));if(b.length)out.push(new Uint8Array(b))}}
 const e=enc.flush();if(e.length)out.push(new Uint8Array(e));return new Blob(out,{type:'audio/mpeg'})}
/* Whisper se inventa frases en los silencios (créditos de subtítulos de YouTube…): fuera */
const HALL=/amara\.org|subt[ií]tul(?:os|ado)\s+(?:realizad|por|cread|hech)|suscr[ií]b|gracias por ver|gracias por (?:su|tu) atenci|^[\s.…,¡!¿?-]*$|^(?:mm+|eh+|ah+)[.…]*$/i;
BS.qBytes=0;BS.qReq=0;
BS.groq=async parts=>{const key=BS.qkey();if(!key||BS.qBusy>Date.now())return null;try{await loadLame()}catch(e){return null}
 const blob=toMp3(parts),fd=new FormData();fd.append('model','whisper-large-v3-turbo');fd.append('language','es');fd.append('temperature','0');fd.append('response_format','verbose_json');fd.append('prompt',BS.qPrompt());fd.append('file',blob,'a.mp3');
 const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),15000);BS.qBytes+=blob.size;BS.qReq++;
 try{const r=await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+key},body:fd,signal:ac.signal});
  if(r.status===429){BS.qBusy=Date.now()+(+r.headers.get('retry-after')||30)*1000;return null}if(r.status===401){BS.qBad=true;return null}if(!r.ok)return null;
  const j=await r.json();
  const segs=Array.isArray(j.segments)?j.segments.filter(s=>!(s.no_speech_prob>.6&&s.avg_logprob<-.7)&&!HALL.test(String(s.text).trim())&&!qEcho(s.text)):null;
  const t=(segs?segs.map(s=>s.text).join(' '):String(j.text||'')).replace(/\s+/g,' ').trim();
  return(!t||HALL.test(t)||qEcho(t))?'':t}catch(e){return null}finally{clearTimeout(tm)}};
/* ---------- oído Gemini (graba + transcribe; funciona en iPhone) ---------- */

/* 🎙️ elegir micro de verdad: al enchufar un mando (DualSense, DualShock, Xbox…) Windows a veces lo pone como micro por defecto
   y el mando no tiene micro → silencio. Abrimos siempre un micro concreto (no «el predeterminado») y nunca el del mando. */
const PADRX=/wireless controller|dualsense|dualshock|xbox|controller|gamepad|mando|ps4|ps5|joy-?con/i;
async function bsMicList(){try{return (await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput')}catch(e){return[]}}
async function bsMicPick(){const L=await bsMicList();if(!L.length||!L.some(d=>d.label))return null;let saved='';try{saved=localStorage.getItem('bs_mic')||''}catch(e){}
 const real=L.filter(d=>d.deviceId!=='default'&&d.deviceId!=='communications');
 if(saved){const m=real.find(d=>d.label===saved);if(m)return m}
 const def=L.find(d=>d.deviceId==='default');const defName=def?def.label.replace(/^[^-–]*[-–]\s*/,''):'';
 const byDef=real.find(d=>defName&&d.label===defName);if(byDef&&!PADRX.test(byDef.label))return byDef;
 return real.find(d=>!PADRX.test(d.label))||byDef||real[0]||null}
async function bsGetMic(base){let s=await navigator.mediaDevices.getUserMedia({audio:base});try{const t=s.getAudioTracks()[0],cur=t.getSettings().deviceId,p=await bsMicPick();
  if(p&&p.deviceId!==cur){const s2=await navigator.mediaDevices.getUserMedia({audio:Object.assign({},base,{deviceId:{exact:p.deviceId}})});s.getTracks().forEach(x=>x.stop());s=s2}}catch(e){}
 return s}
/* ---------- cámara: si la del portátil no da imagen, usar otra (USB) y recordarla ---------- */
(function(){const md=navigator.mediaDevices;if(!md||!md.getUserMedia||md.__bsCam)return;md.__bsCam=1;const orig=md.getUserMedia.bind(md);
 const camList=async()=>{try{return (await md.enumerateDevices()).filter(d=>d.kind==='videoinput')}catch(e){return[]}};
 const lum=async(s)=>{try{const t=s.getVideoTracks()[0];const v=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=new MediaStream([t]);await v.play().catch(()=>{});
   const c=document.createElement('canvas');c.width=32;c.height=24;const x=c.getContext('2d',{willReadFrequently:true});let best=0;
   for(let i=0;i<8;i++){await new Promise(r=>setTimeout(r,180));if(!v.videoWidth)continue;x.drawImage(v,0,0,32,24);const d=x.getImageData(0,0,32,24).data;let m=0,mn=255,mx=0;for(let k=0;k<d.length;k+=4){const l=(d[k]+d[k+1]+d[k+2])/3;m+=l;if(l<mn)mn=l;if(l>mx)mx=l}m/=d.length/4;best=Math.max(best,m+(mx-mn))}
   v.pause();v.srcObject=null;return best}catch(e){return 99}};
 const withDev=(c,id)=>{const v=(typeof c.video==='object'&&c.video)?Object.assign({},c.video):{};delete v.facingMode;v.deviceId={exact:id};return Object.assign({},c,{video:v})};
 window.bsCamList=camList;
 md.getUserMedia=async function(c){
  if(!c||!c.video||(typeof c.video==='object'&&c.video.deviceId)||/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent))return orig(c);
  let saved='';try{saved=localStorage.getItem('bs_cam')||''}catch(e){}
  let L=await camList();
  if(saved){const m=L.find(d=>d.label===saved);if(m){try{return await orig(withDev(c,m.deviceId))}catch(e){}}}
  let s=null,err=null;try{s=await orig(c)}catch(e){err=e}
  if(!L.some(d=>d.label))L=await camList();
  if(L.length<2||(s&&(saved||md.__bsCamOK))){if(s)return s;throw err}
  const cur=s?s.getVideoTracks()[0].getSettings().deviceId:null;
  if(s&&await lum(s)>=8){md.__bsCamOK=1;return s}
  for(const d of L){if(d.deviceId===cur)continue;try{const s2=await orig(withDev(c,d.deviceId));if(!s||await lum(s2)>=8){if(s)s.getTracks().forEach(t=>t.stop());try{localStorage.setItem('bs_cam',d.label)}catch(e){}md.__bsCamOK=1;try{window.toast&&toast('📷 La cámara de antes no daba imagen: uso '+(d.label||'la otra'))}catch(e){}return s2}s2.getTracks().forEach(t=>t.stop())}catch(e){}}
  md.__bsCamOK=1;if(s)return s;throw err};
})();
window.bsGetMic=bsGetMic;window.bsMicList=bsMicList;window.bsMicPick=bsMicPick;window.PADRX=PADRX;
function makeEar(){if(!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia))return null;
 let want=false,stream=null,ac=null,src=null,proc=null,cbP=()=>{},cbF=()=>{},cbS=()=>{},state='idle';
 const setState=(s,reason)=>{if(state===s)return;state=s;cbS({state:s,reason})};
 const SR=16000;let rate=48000,ring=[],ringLen=0,seg=null,floor=.004,speakMs=0,quietMs=0,segMs=0,interimSent=false,busy=0,queue=Promise.resolve(),lastF='';
 const PRE=.5,END_MS=900,MAX_MS=25000,MIN_MS=350;
 const down=b=>{const r=rate/SR,n=Math.floor(b.length/r),o=new Float32Array(n);for(let i=0;i<n;i++){const a=Math.floor(i*r),z=Math.min(b.length,Math.floor((i+1)*r));let s=0;for(let j=a;j<z;j++)s+=b[j];o[i]=s/Math.max(1,z-a)}return o};
 const wav=parts=>{let n=0;parts.forEach(p=>n+=p.length);const pk=new Float32Array(n);let o=0;parts.forEach(p=>{pk.set(p,o);o+=p.length});let mx=0;for(let i=0;i<n;i++)mx=Math.max(mx,Math.abs(pk[i]));const g=mx>0?Math.min(8,.9/mx):1;
  const b=new ArrayBuffer(44+n*2),v=new DataView(b),w=(p,s)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i))};w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,SR,true);v.setUint32(28,SR*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){const s=Math.max(-1,Math.min(1,pk[i]*g));v.setInt16(44+i*2,s<0?s*32768:s*32767,true)}return new Uint8Array(b)};
 const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
 const EM=['gemini-flash-lite-latest','gemini-3.5-flash-lite','gemini-flash-latest','gemini-3.8-flash'];const ebad={};
 const PROMPT='Transcribe literalmente, en español de España, lo que dice la persona que habla cerca del micrófono (registro coloquial, puede haber tacos, risas o frases a medias). Ignora música, la tele, una voz de narrador o locutor sonando de fondo y ruidos. Devuelve SOLO el texto transcrito, sin comillas ni comentarios. Si no hay habla clara de alguien cerca, devuelve exactamente: - Los dos amigos se llaman Chaves e Isra (escríbelos así), y al asistente le llaman «jefe».'
 const transcribe=async parts=>{const key=BS.gkey();if(!key)throw{code:'nokey'};const data=b64(wav(parts));
  for(const m of EM.filter(m=>!(ebad[m]>Date.now()))){let r;try{r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{role:'user',parts:[{inline_data:{mime_type:'audio/wav',data}},{text:PROMPT}]}],generationConfig:{temperature:0,maxOutputTokens:400}})})}catch(e){continue}
   if(r.status===404){ebad[m]=Date.now()+864e5;continue}if(!r.ok){ebad[m]=Date.now()+(r.status===429?30000:15000);continue}
   const j=await r.json();let t=((j.candidates||[])[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('').trim().replace(/^["«“]|["»”]$/g,'').trim();
   if(!t||t==='-'||/^[-–.\s]*$/.test(t)||/^\[?(m[uú]sica|ruido|silencio|risas?)\]?\.?$/i.test(t))return'';return t}
  throw{code:'busy'}};
 BS.gemTr=transcribe;BS.gTr=async parts=>{if(BS.qkey()){const t=await BS.groq(parts);if(t!==null)return t}return transcribe(parts)};
 const flush=(final)=>{const parts=seg.slice();if(final){seg=null;interimSent=false}
  if(final){if(segMs<MIN_MS)return;busy++;queue=queue.then(()=>transcribe(parts)).then(t=>{if(t&&t!==lastF){lastF=t;cbF({text:t})}}).catch(e=>{if(e&&e.code==='nokey'){want=false;stopAll();setState('idle','not_granted')}}).finally(()=>busy--)}
  else{transcribe(parts).then(t=>{if(t&&seg)cbP({text:t})}).catch(()=>{})}};
 const onAudio=e=>{if(!want)return;const x=down(e.inputBuffer.getChannelData(0));const ms=x.length/SR*1000;let s=0;for(let i=0;i<x.length;i++)s+=x[i]*x[i];const rms=Math.sqrt(s/x.length);
  const thr=Math.max(.012,floor*3.2),loud=rms>thr;
  if(!seg){if(!loud)floor=floor*.95+rms*.05;ring.push(x);ringLen+=x.length;while(ringLen-ring[0].length>SR*PRE){ringLen-=ring.shift().length}
   speakMs=loud?speakMs+ms:0;if(speakMs>=120){seg=ring.slice();ring=[];ringLen=0;segMs=speakMs;quietMs=0;interimSent=false}return}
  seg.push(x);segMs+=ms;quietMs=loud?0:quietMs+ms;
  if(!interimSent&&segMs>2600&&quietMs<300){interimSent=true;flush(false)}
  if(quietMs>=END_MS||segMs>=MAX_MS){speakMs=0;flush(true)}};
 const stopAll=()=>{try{proc&&proc.disconnect()}catch(e){}try{src&&src.disconnect()}catch(e){}try{stream&&stream.getTracks().forEach(t=>t.stop())}catch(e){}try{ac&&ac.close()}catch(e){}proc=src=stream=ac=null;seg=null;ring=[];ringLen=0};
 return{engine:'gemini',onPartial:f=>cbP=f,onFinal:f=>cbF=f,onState:f=>cbS=f,
  start:async()=>{if(want)return;if(!BS.gkey())throw{code:'unavailable',message:'Falta la clave de IA'};want=true;
   try{stream=await bsGetMic({echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1})}catch(e){want=false;setState('idle','not_granted');throw{code:'not_granted',message:String(e)}}
   ac=new (window.AudioContext||window.webkitAudioContext)();try{await ac.resume()}catch(e){}rate=ac.sampleRate;src=ac.createMediaStreamSource(stream);proc=ac.createScriptProcessor(4096,1,1);proc.onaudioprocess=onAudio;src.connect(proc);const z=ac.createGain();z.gain.value=0;proc.connect(z);z.connect(ac.destination);
   stream.getTracks()[0].onended=()=>{if(want){want=false;stopAll();setState('idle','error')}};setState('listening')},
  stop:async()=>{const had=!!seg;if(had)flush(true);want=false;stopAll();await queue.catch(()=>{});setState('idle','viewer_stopped')}}}
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
BS.earMode=()=>{try{return localStorage.getItem('bs_ear')||'auto'}catch(e){return'auto'}};BS.setEar=m=>{try{localStorage.setItem('bs_ear',m)}catch(e){}};
/* ---------- oído local (Vosk, sin internet ni límites) + Gemini solo para lo que se le dice al jefe ---------- */
function makeVosk(){if(!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia)||typeof WebAssembly!=='object')return null;
 let want=false,stream=null,ac=null,src=null,proc=null,rec=null,cbP=()=>{},cbF=()=>{},cbS=()=>{},cbA=null,state='idle',lastP='';
 /* bloques para Groq: detector de voz propio (energía con suelo de ruido adaptable) */
 let vFloor=.004,vOn=false,vLoud=0,vQuiet=0,seg=[],segMs=0,segPk=0,blk=[],blkMs=0,blkPk=0,blkV=[],idleMs=0,qQ=Promise.resolve(),wl=null;
 const wake=async()=>{try{if('wakeLock' in navigator&&document.visibilityState==='visible'&&!wl){wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>{wl=null})}}catch(e){}};
 document.addEventListener('visibilitychange',()=>{if(want&&document.visibilityState==='visible')wake()});
 const flushBlk=()=>{if(!blk.length)return;const parts=blk,ms=blkMs,pk=blkPk,vt=blkV.join(' ').trim();blk=[];blkMs=0;blkPk=0;blkV=[];
  if(!cbA)return;qQ=qQ.then(async()=>{const t=BS.qkey()?await BS.groq(parts):null;if(t)cbA({text:t,lvl:pk,ms});else if(t===null&&vt)cbA({text:vt,lvl:pk,ms,rough:true})})};
 const vad=(x,rms,ms)=>{const thr=Math.max(.01,vFloor*3);const loud=rms>thr;
  if(!vOn){if(!loud)vFloor=vFloor*.97+rms*.03;vLoud=loud?vLoud+ms:0;pre.push(x);preMs+=ms;while(preMs>450&&pre.length>1)preMs-=pre.shift().length/16;
   if(vLoud>=150){vOn=true;seg=pre.slice();segMs=preMs;segPk=rms;pre=[];preMs=0;vQuiet=0}else{idleMs+=ms;if(blk.length&&(idleMs>4000||(blkMs>=3000&&idleMs>2500)))flushBlk()}return}
  seg.push(x);segMs+=ms;if(rms>segPk)segPk=rms;vQuiet=loud?0:vQuiet+ms;
  if(vQuiet>=700||segMs>20000){vOn=false;vLoud=0;idleMs=0;if(segMs-vQuiet>=300){blk.push(...seg);blkMs+=segMs;if(segPk>blkPk)blkPk=segPk}seg=[];segMs=0;if(blkMs>=10000)flushBlk()}};
 let pre=[],preMs=0;
 const setState=(s,reason)=>{if(state===s)return;state=s;cbS({state:s,reason})};
 const SR=16000;let rate=48000,chunks=[],total=0,markAt=-1,peak=0,capPeak=0;
 let modelP=null;const loadModel=()=>{if(modelP)return modelP;modelP=new Promise((res,rej)=>{const go=()=>BS.off.model().then(u=>Vosk.createModel(u)).then(res,rej);if(window.Vosk)go();else{const s=document.createElement('script');s.src='vosk/vosk.js';s.onload=go;s.onerror=()=>rej(new Error('vosk'));document.head.appendChild(s)}});modelP.catch(()=>{modelP=null});return modelP};
 const down=b=>{const r=rate/SR,n=Math.floor(b.length/r),o=new Float32Array(n);for(let i=0;i<n;i++){const a=Math.floor(i*r),z=Math.min(b.length,Math.floor((i+1)*r));let s=0;for(let j=a;j<z;j++)s+=b[j];o[i]=s/Math.max(1,z-a)}return o};
 const onAudio=e=>{if(!want)return;const ib=e.inputBuffer,raw=ib.getChannelData(0);try{rec&&rec.acceptWaveform(ib)}catch(err){}
  const x=down(raw);let s=0;for(let i=0;i<x.length;i++)s+=x[i]*x[i];const rms=Math.sqrt(s/x.length);if(rms>peak)peak=rms;vad(x,rms,x.length/16);if(markAt>=0&&rms>capPeak)capPeak=rms;
  chunks.push(x);total+=x.length;let keep=0;for(let i=chunks.length-1;i>=0;i--){keep+=chunks[i].length;if(keep>SR*45){chunks.splice(0,i);break}}};
 const stopAll=()=>{try{proc&&proc.disconnect()}catch(e){}try{src&&src.disconnect()}catch(e){}try{stream&&stream.getTracks().forEach(t=>t.stop())}catch(e){}try{rec&&rec.remove()}catch(e){}try{ac&&ac.close()}catch(e){}proc=src=stream=ac=rec=null};
 const api={engine:'vosk',onPartial:f=>cbP=f,onFinal:f=>cbF=f,onState:f=>cbS=f,onAccurate:f=>cbA=f,accurate:()=>!!(cbA&&BS.qkey()),lvl:()=>peak,
  mark:()=>{markAt=Math.max(0,total-SR*2);capPeak=0},capLvl:()=>capPeak,
  /* audio desde mark() hasta ahora → Gemini (texto fiel). null si no hay clave o falla: entonces vale el texto local */
  take:async()=>{if(markAt<0)return null;const from=markAt;markAt=-1;const key=BS.gkey();if(!key||!BS.gTr)return null;
   let base=total,parts=[];for(let i=chunks.length-1;i>=0&&base>from;i--){base-=chunks[i].length;parts.unshift(base>=from?chunks[i]:chunks[i].subarray(from-base))}
   let n=0;parts.forEach(p=>n+=p.length);if(n<SR*.4)return null;while(n>SR*30){n-=parts[0].length;parts.shift()}
   try{const t=await Promise.race([BS.gTr(parts),new Promise(r=>setTimeout(()=>r(null),9000))]);return t||null}catch(e){return null}},
  start:async()=>{if(want)return;want=true;chunks=[];if(markAt>=0)markAt=total;
   ac=new (window.AudioContext||window.webkitAudioContext)();try{ac.resume()}catch(e){}rate=ac.sampleRate;setState('loading');
   try{stream=await bsGetMic({echoCancellation:true,noiseSuppression:true,autoGainControl:false,channelCount:1})}catch(e){want=false;stopAll();setState('idle','not_granted');throw{code:'not_granted',message:String(e)}}
   let model;try{model=await loadModel()}catch(e){want=false;stopAll();setState('idle','error');throw{code:'unavailable',message:'No se ha podido cargar el oído local'}}
   if(!want){stopAll();return}
   rec=new model.KaldiRecognizer(rate);
   rec.on('partialresult',m=>{const t=(m.result&&m.result.partial||'').trim();if(t&&t!==lastP){lastP=t;cbP({text:t})}});
   rec.on('result',m=>{const t=(m.result&&m.result.text||'').trim();lastP='';const l=peak;peak=0;if(t){blkV.push(t);cbF({text:t,lvl:l})}});
   src=ac.createMediaStreamSource(stream);proc=ac.createScriptProcessor(4096,1,1);proc.onaudioprocess=onAudio;src.connect(proc);const z=ac.createGain();z.gain.value=0;proc.connect(z);z.connect(ac.destination);
   stream.getTracks()[0].onended=()=>{if(want){want=false;stopAll();setState('idle','error')}};wake();setState('listening')},
  stop:async()=>{if(!want&&!stream)return;want=false;if(vOn&&segMs>300){blk.push(...seg);blkMs+=segMs}vOn=false;seg=[];segMs=0;flushBlk();try{wl&&wl.release()}catch(e){}wl=null;try{rec&&rec.retrieveFinalResult()}catch(e){}await new Promise(r=>setTimeout(r,450));stopAll();setState('idle','viewer_stopped')},
  preload:()=>loadModel().catch(()=>{})};
 return api}
function pickDict(){const web=makeDict(),ear=makeEar(),vk=makeVosk(),m=BS.earMode(),phone=BS.role==='0'||BS.role==='1'||BS.role==='2';
 if(m==='web'&&web)return web;if(m==='gemini'&&ear)return ear;if(m==='vosk'&&vk)return vk;
 /* auto: móviles e iPhone → oído local (Vosk) + Gemini para las órdenes; ordenador con Chrome → dictado del navegador */
 if(vk)return vk;if(!web&&ear)return ear;return web||ear}
BS.ios=IOS;
const dictObj=pickDict(),ttsObj=makeTts();BS.earEngine=()=>dictObj&&dictObj.engine||'web';
window.claude={use:name=>new Promise(res=>setTimeout(()=>{if(name==='dictation')res(dictObj);else if(name==='sample')res(sample());else if(name==='tts')res(ttsObj);else if(name==='room'){connect();res(room)}else res(null)},0))};
BS.offClaude=true;
})();

;addEventListener("hashchange",function(){if(/[#&]r=/.test(location.hash))location.reload();});
;document.addEventListener('DOMContentLoaded',()=>{if(!BS.needJoin)return;const ov=document.createElement('div');ov.id='bsjoin';ov.style.cssText='position:fixed;inset:0;z-index:99998;background:radial-gradient(circle at 50% 40%,#3a1c0c,#0b0705 70%);color:#f3e4cf;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;font:16px system-ui;text-align:center;padding:24px';
 ov.innerHTML='<div style="font:800 30px system-ui">Bitácora del Sofá</div><div style="opacity:.8;max-width:320px">Este móvil será tu mando y tu micro. Escanea el QR que sale en el ordenador.</div><button class="j1" style="font:700 19px system-ui;padding:18px 26px;border-radius:18px;border:0;background:#ff8c3a;color:#1b0f08;width:min(86vw,360px)">📷 Escanear el QR</button><button class="j2" style="font:600 15px system-ui;padding:12px 20px;border-radius:14px;border:0;background:#3a2a20;color:#f3e4cf">💻 Usar este móvil como pantalla principal</button>';
 document.body.appendChild(ov);ov.querySelector('.j1').onclick=()=>BS.scan().then(u=>{if(u)BS.joinFrom(u)});ov.querySelector('.j2').onclick=()=>ov.remove()});
