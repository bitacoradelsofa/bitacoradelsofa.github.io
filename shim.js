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
 return{engine:'web',onPartial:f=>cbP=f,onFinal:f=>cbF=f,onState:f=>cbS=f,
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
/* ---------- oído Gemini (graba + transcribe; funciona en iPhone) ---------- */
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
 const PROMPT='Transcribe literalmente, en español de España, lo que dice la persona que habla cerca del micrófono (registro coloquial, puede haber tacos, risas o frases a medias). Ignora música, la tele, una voz de narrador o locutor sonando de fondo y ruidos. Devuelve SOLO el texto transcrito, sin comillas ni comentarios. Si no hay habla clara de alguien cerca, devuelve exactamente: -';
 const transcribe=async parts=>{const key=BS.gkey();if(!key)throw{code:'nokey'};const data=b64(wav(parts));
  for(const m of EM.filter(m=>!(ebad[m]>Date.now()))){let r;try{r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{role:'user',parts:[{inline_data:{mime_type:'audio/wav',data}},{text:PROMPT}]}],generationConfig:{temperature:0,maxOutputTokens:400}})})}catch(e){continue}
   if(r.status===404){ebad[m]=Date.now()+864e5;continue}if(!r.ok){ebad[m]=Date.now()+(r.status===429?30000:15000);continue}
   const j=await r.json();let t=((j.candidates||[])[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('').trim().replace(/^["«“]|["»”]$/g,'').trim();
   if(!t||t==='-'||/^[-–.\s]*$/.test(t)||/^\[?(m[uú]sica|ruido|silencio|risas?)\]?\.?$/i.test(t))return'';return t}
  throw{code:'busy'}};
 BS.gTr=transcribe;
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
   try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}})}catch(e){want=false;setState('idle','not_granted');throw{code:'not_granted',message:String(e)}}
   ac=new (window.AudioContext||window.webkitAudioContext)();try{await ac.resume()}catch(e){}rate=ac.sampleRate;src=ac.createMediaStreamSource(stream);proc=ac.createScriptProcessor(4096,1,1);proc.onaudioprocess=onAudio;src.connect(proc);const z=ac.createGain();z.gain.value=0;proc.connect(z);z.connect(ac.destination);
   stream.getTracks()[0].onended=()=>{if(want){want=false;stopAll();setState('idle','error')}};setState('listening')},
  stop:async()=>{const had=!!seg;if(had)flush(true);want=false;stopAll();await queue.catch(()=>{});setState('idle','viewer_stopped')}}}
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
BS.earMode=()=>{try{return localStorage.getItem('bs_ear')||'auto'}catch(e){return'auto'}};BS.setEar=m=>{try{localStorage.setItem('bs_ear',m)}catch(e){}};
/* ---------- oído local (Vosk, sin internet ni límites) + Gemini solo para lo que se le dice al jefe ---------- */
function makeVosk(){if(!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia)||typeof WebAssembly!=='object')return null;
 let want=false,stream=null,ac=null,src=null,proc=null,rec=null,cbP=()=>{},cbF=()=>{},cbS=()=>{},state='idle',lastP='';
 const setState=(s,reason)=>{if(state===s)return;state=s;cbS({state:s,reason})};
 const SR=16000;let rate=48000,chunks=[],total=0,markAt=-1,peak=0,capPeak=0;
 let modelP=null;const loadModel=()=>{if(modelP)return modelP;modelP=new Promise((res,rej)=>{const go=()=>Vosk.createModel('vosk/model.tar.gz').then(res,rej);if(window.Vosk)go();else{const s=document.createElement('script');s.src='vosk/vosk.js';s.onload=go;s.onerror=()=>rej(new Error('vosk'));document.head.appendChild(s)}});modelP.catch(()=>{modelP=null});return modelP};
 const down=b=>{const r=rate/SR,n=Math.floor(b.length/r),o=new Float32Array(n);for(let i=0;i<n;i++){const a=Math.floor(i*r),z=Math.min(b.length,Math.floor((i+1)*r));let s=0;for(let j=a;j<z;j++)s+=b[j];o[i]=s/Math.max(1,z-a)}return o};
 const onAudio=e=>{if(!want)return;const ib=e.inputBuffer,raw=ib.getChannelData(0);try{rec&&rec.acceptWaveform(ib)}catch(err){}
  const x=down(raw);let s=0;for(let i=0;i<x.length;i++)s+=x[i]*x[i];const rms=Math.sqrt(s/x.length);if(rms>peak)peak=rms;if(markAt>=0&&rms>capPeak)capPeak=rms;
  chunks.push(x);total+=x.length;let keep=0;for(let i=chunks.length-1;i>=0;i--){keep+=chunks[i].length;if(keep>SR*45){chunks.splice(0,i);break}}};
 const stopAll=()=>{try{proc&&proc.disconnect()}catch(e){}try{src&&src.disconnect()}catch(e){}try{stream&&stream.getTracks().forEach(t=>t.stop())}catch(e){}try{rec&&rec.remove()}catch(e){}try{ac&&ac.close()}catch(e){}proc=src=stream=ac=rec=null};
 const api={engine:'vosk',onPartial:f=>cbP=f,onFinal:f=>cbF=f,onState:f=>cbS=f,lvl:()=>peak,
  mark:()=>{markAt=Math.max(0,total-SR*2);capPeak=0},capLvl:()=>capPeak,
  /* audio desde mark() hasta ahora → Gemini (texto fiel). null si no hay clave o falla: entonces vale el texto local */
  take:async()=>{if(markAt<0)return null;const from=markAt;markAt=-1;const key=BS.gkey();if(!key||!BS.gTr)return null;
   let base=total,parts=[];for(let i=chunks.length-1;i>=0&&base>from;i--){base-=chunks[i].length;parts.unshift(base>=from?chunks[i]:chunks[i].subarray(from-base))}
   let n=0;parts.forEach(p=>n+=p.length);if(n<SR*.4)return null;while(n>SR*30){n-=parts[0].length;parts.shift()}
   try{const t=await Promise.race([BS.gTr(parts),new Promise(r=>setTimeout(()=>r(null),9000))]);return t||null}catch(e){return null}},
  start:async()=>{if(want)return;want=true;chunks=[];if(markAt>=0)markAt=total;
   ac=new (window.AudioContext||window.webkitAudioContext)();try{ac.resume()}catch(e){}rate=ac.sampleRate;setState('loading');
   try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:false,channelCount:1}})}catch(e){want=false;stopAll();setState('idle','not_granted');throw{code:'not_granted',message:String(e)}}
   let model;try{model=await loadModel()}catch(e){want=false;stopAll();setState('idle','error');throw{code:'unavailable',message:'No se ha podido cargar el oído local'}}
   if(!want){stopAll();return}
   rec=new model.KaldiRecognizer(rate);
   rec.on('partialresult',m=>{const t=(m.result&&m.result.partial||'').trim();if(t&&t!==lastP){lastP=t;cbP({text:t})}});
   rec.on('result',m=>{const t=(m.result&&m.result.text||'').trim();lastP='';const l=peak;peak=0;if(t)cbF({text:t,lvl:l})});
   src=ac.createMediaStreamSource(stream);proc=ac.createScriptProcessor(4096,1,1);proc.onaudioprocess=onAudio;src.connect(proc);const z=ac.createGain();z.gain.value=0;proc.connect(z);z.connect(ac.destination);
   stream.getTracks()[0].onended=()=>{if(want){want=false;stopAll();setState('idle','error')}};setState('listening')},
  stop:async()=>{if(!want&&!stream)return;want=false;try{rec&&rec.retrieveFinalResult()}catch(e){}await new Promise(r=>setTimeout(r,450));stopAll();setState('idle','viewer_stopped')},
  preload:()=>loadModel().catch(()=>{})};
 return api}
function pickDict(){const web=makeDict(),ear=makeEar(),vk=makeVosk(),m=BS.earMode(),phone=BS.role==='0'||BS.role==='1';
 if(m==='web'&&web)return web;if(m==='gemini'&&ear)return ear;if(m==='vosk'&&vk)return vk;
 /* auto: móviles e iPhone → oído local (Vosk) + Gemini para las órdenes; ordenador con Chrome → dictado del navegador */
 if((phone||IOS||!web)&&vk)return vk;if(!web&&ear)return ear;return web||ear}
BS.ios=IOS;
const dictObj=pickDict(),ttsObj=makeTts();BS.earEngine=()=>dictObj&&dictObj.engine||'web';
window.claude={use:name=>new Promise(res=>setTimeout(()=>{if(name==='dictation')res(dictObj);else if(name==='sample')res(sample());else if(name==='tts')res(ttsObj);else if(name==='room'){connect();res(room)}else res(null)},0))};
BS.offClaude=true;
})();

;addEventListener("hashchange",function(){if(/[#&]r=/.test(location.hash))location.reload();});
