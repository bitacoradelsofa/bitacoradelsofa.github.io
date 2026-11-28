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
 return{onPartial:f=>cbP=f,onFinal:f=>cbF=f,onState:f=>cbS=f,
  start:()=>new Promise((res,rej)=>{try{if(!rec)mk();want=true;rec.start();res()}catch(e){if(String(e).includes('already'))res();else rej({code:'dismissed',message:String(e)})}}),
  stop:()=>new Promise(res=>{want=false;try{rec&&rec.stop()}catch(e){}setTimeout(res,300)})}}
/* ---------- IA (Gemini) ---------- */
const GK='bs_gkey';BS.gkey=()=>{try{return localStorage.getItem(GK)||window.BS_GEMINI_KEY||''}catch(e){return window.BS_GEMINI_KEY||''}};BS.setGkey=k=>{try{localStorage.setItem(GK,k.trim())}catch(e){}};
const MODELS={complex:['gemini-3.8-flash','gemini-flash-latest','gemini-3.5-flash','gemini-3.7-flash','gemini-3.5-flash-lite','gemini-flash-lite-latest'],default:['gemini-flash-latest','gemini-3.8-flash','gemini-3.5-flash','gemini-3.5-flash-lite','gemini-flash-lite-latest'],quick:['gemini-flash-lite-latest','gemini-3.5-flash-lite','gemini-flash-latest','gemini-3.8-flash']};
const bad={};function sample(){const key=BS.gkey();if(!key)return null;
 const call=async(input,opts={},json)=>{const key=BS.gkey();const msgs=typeof input==='string'?[{role:'user',content:input}]:input;
  const body={contents:msgs.map(x=>({role:x.role==='assistant'?'model':'user',parts:[{text:x.content}]})),generationConfig:{temperature:.9,maxOutputTokens:opts.modelTier==='complex'?24000:4096}};
  if(json)body.generationConfig.responseMimeType='application/json';const list=(MODELS[opts.modelTier]||MODELS.default).filter(m=>!(bad[m]>Date.now()));let last=null;
  for(const m of list){const stream=opts.onText&&!json;const url=`https://generativelanguage.googleapis.com/v1beta/models/${m}:${stream?'streamGenerateContent?alt=sse&':'generateContent?'}key=${encodeURIComponent(key)}`;
   let r;try{r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:opts.signal})}catch(e){if(opts.signal&&opts.signal.aborted)throw e;last={code:'error',message:String(e)};continue}
   if(r.status===404){bad[m]=Date.now()+864e5;continue}if(r.status===503||r.status===500){bad[m]=Date.now()+60000;last={code:'error',message:'Gemini ocupado'};continue}if(r.status===429){bad[m]=Date.now()+60000;last={code:'rate_limited',message:'Gemini: límite gratis alcanzado'};continue}
   if(!r.ok){last={code:'error',message:'Gemini '+r.status};continue}
   const txt=j=>((j.candidates||[])[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('');
   if(stream){const rd=r.body.getReader(),td=new TextDecoder();let buf='',text='';for(;;){const {done,value}=await rd.read();if(done)break;buf+=td.decode(value,{stream:true});let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line.startsWith('data:'))continue;try{const d=txt(JSON.parse(line.slice(5)));if(d){text+=d;opts.onText({text,delta:d})}}catch(e){}}}return{text,truncated:false,model:m}}
   const j=await r.json();return{text:txt(j),truncated:false,model:m}}
  throw last||{code:'error',message:'Gemini no responde'}};
 const s=(input,opts)=>call(input,opts,false);
 s.json=async(input,opts={})=>{const r=await call(input,opts,true);let t=r.text.trim().replace(/^```(?:json)?/,'').replace(/```$/,'');try{return JSON.parse(t)}catch(e){const m=t.match(/\{[\s\S]*\}/);if(m)return JSON.parse(m[0]);throw{code:'error',message:'JSON'}}};
 s.limits=async()=>({images:false});return s}
/* ---------- voz (speechSynthesis) ---------- */
function makeTts(){if(!window.speechSynthesis&&!BS.gkey())return null;let voice=null;const pickV=()=>{if(!window.speechSynthesis)return;const vs=speechSynthesis.getVoices().filter(v=>/^es/i.test(v.lang));voice=vs.find(v=>/es-ES/i.test(v.lang)&&/google|natural|neural|online/i.test(v.name))||vs.find(v=>/es-ES/i.test(v.lang))||vs[0]||null};pickV();if(window.speechSynthesis)speechSynthesis.onvoiceschanged=pickV;
 const local=t=>new Promise(res=>{try{const u=new SpeechSynthesisUtterance(String(t));u.lang='es-ES';if(voice)u.voice=voice;u.rate=.98;u.pitch=.9;u.onend=res;u.onerror=res;speechSynthesis.speak(u);setTimeout(res,Math.min(30000,2000+String(t).length*110))}catch(e){res()}});
 let gOff=0;const gem=async t=>{const key=BS.gkey();if(!key||Date.now()<gOff)return false;for(const m of ['gemini-3.8-flash-tts','gemini-3.1-flash-tts-preview','gemini-2.5-flash-preview-tts']){if(bad[m]>Date.now())continue;try{const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:'Lee en español de España, con voz grave, cálida y tranquila, como un locutor de radio de madrugada: '+t}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:'Charon'}}}}})});
   if(!r.ok){bad[m]=Date.now()+(r.status===404?864e5:120000);continue}const j=await r.json();const part=((j.candidates||[])[0]?.content?.parts||[]).find(p=>p.inlineData);if(!part)continue;const raw=Uint8Array.from(atob(part.inlineData.data),c=>c.charCodeAt(0));let mime=part.inlineData.mimeType||'audio/wav';let blob;
   if(/L16|pcm/i.test(mime)){const rate=+(mime.match(/rate=(\d+)/)||[0,24000])[1];const h=new DataView(new ArrayBuffer(44));const w=(o,s)=>[...s].forEach((c,i)=>h.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');h.setUint32(4,36+raw.length,true);w(8,'WAVE');w(12,'fmt ');h.setUint32(16,16,true);h.setUint16(20,1,true);h.setUint16(22,1,true);h.setUint32(24,rate,true);h.setUint32(28,rate*2,true);h.setUint16(32,2,true);h.setUint16(34,16,true);w(36,'data');h.setUint32(40,raw.length,true);blob=new Blob([h.buffer,raw],{type:'audio/wav'})}else blob=new Blob([raw],{type:mime});
   const a=new Audio(URL.createObjectURL(blob));await new Promise(res=>{a.onended=res;a.onerror=res;a.play().catch(res)});return true}catch(e){}}gOff=Date.now()+120000;return false};
 return{speak:async t=>{if(await gem(t))return;if(window.speechSynthesis)await local(t)}}}
const dictObj=makeDict(),ttsObj=makeTts();
window.claude={use:name=>new Promise(res=>setTimeout(()=>{if(name==='dictation')res(dictObj);else if(name==='sample')res(sample());else if(name==='tts')res(ttsObj);else if(name==='room'){connect();res(room)}else res(null)},0))};
BS.offClaude=true;
})();

;addEventListener("hashchange",function(){if(/[#&]r=/.test(location.hash))location.reload();});
