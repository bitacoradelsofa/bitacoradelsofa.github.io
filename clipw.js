/* Bitácora del Sofá · motor de clips (worker)
   Codifica pantalla/cámara + audio en H.264/AAC|Opus, guarda un buffer rodante en el disco privado del navegador (OPFS)
   y corta clips MP4 sin recodificar. Nada sale del ordenador. */
importScripts('mp4-muxer.js');
const W=1280,H=720,KEYUS=2e6,BLKUS=10e6;
let root=null,dir=null,venc=null,aenc=null,cv=null,cx=null,mode='pantalla',T0=0,wall0=0,on=false;
let vMeta=null,aMeta=null,acodec='opus',sr=48000,ch=2;
let corner='l',colF=null,colC=null,colRd=null,shot=null,lastKey=-1e12,lastEnc=-1e12,lastTs=-1,camF=null,scrF=null,tick=null,aBase=-1,aSamples=0;
let cur=null,bi=0,blocks=[],pins=[],WINDOW=12*60e3,busy=Promise.resolve();
const now=()=>performance.now(),tsNow=()=>Math.round((now()-T0)*1000),wallOf=ts=>wall0+ts/1000;
const post=(t,o)=>postMessage(Object.assign({t},o||{}));
let diskWarned=0;const diskErr=e=>{const m=(e&&e.message)||String(e);if(Date.now()-diskWarned>60000){diskWarned=Date.now();post('disk',{m})}};

async function openDir(sid){root=await navigator.storage.getDirectory();const r=await root.getDirectoryHandle('rec',{create:true});dir=await r.getDirectoryHandle(sid,{create:true})}
function newBlock(ts){cur={idx:bi++,ts0:ts,ts1:ts,parts:[],items:[],len:0}}
function pushChunk(k,key,ts,dur,data){if(!cur)newBlock(ts);cur.items.push([k,key?1:0,ts,dur||0,cur.len,data.byteLength]);cur.parts.push(data);cur.len+=data.byteLength;if(ts>cur.ts1)cur.ts1=ts}
async function flushBlock(){if(!cur||!cur.items.length){cur=null;return}const b=cur;cur=null;const buf=new Uint8Array(b.len);let o=0;b.parts.forEach(p=>{buf.set(p,o);o+=p.byteLength});
  const fh=await dir.getFileHandle('b'+b.idx,{create:true});const ah=await fh.createSyncAccessHandle();ah.truncate(0);ah.write(buf,{at:0});ah.flush();ah.close();
  const m={idx:b.idx,ts0:b.ts0,ts1:b.ts1,t0:wallOf(b.ts0),t1:wallOf(b.ts1),items:b.items,bytes:b.len};blocks.push(m);
  try{const jh=await dir.getFileHandle('b'+b.idx+'.json',{create:true});const jw=await jh.createSyncAccessHandle();const jb=new TextEncoder().encode(JSON.stringify(m));jw.truncate(0);jw.write(jb,{at:0});jw.flush();jw.close()}catch(e){}
  await gc();stats()}
const pinned=m=>pins.some(p=>m.t1>=p.a&&m.t0<=p.b);
async function gc(){const lim=Date.now()-WINDOW,keep=[];for(const m of blocks){if(m.t1<lim&&!pinned(m)){try{await dir.removeEntry('b'+m.idx)}catch(e){}try{await dir.removeEntry('b'+m.idx+'.json')}catch(e){}}else keep.push(m)}blocks=keep}
function stats(){let bytes=0,pb=0;blocks.forEach(m=>{bytes+=m.bytes;if(pinned(m))pb+=m.bytes});post('stats',{bytes,pinnedBytes:pb,blocks:blocks.length,from:blocks.length?blocks[0].t0:0,to:blocks.length?blocks[blocks.length-1].t1:0})}

function draw(){cx.fillStyle='#000';cx.fillRect(0,0,W,H);
  const fit=(f,x,y,w,h)=>{const fw=f.displayWidth,fh=f.displayHeight,s=Math.min(w/fw,h/fh),dw=fw*s,dh=fh*s;cx.drawImage(f,x+(w-dw)/2,y+(h-dh)/2,dw,dh)};
  const cover=(f,x,y,w,h)=>{const fw=f.displayWidth,fh=f.displayHeight,s=Math.max(w/fw,h/fh),sw=w/s,sh=h/s;cx.drawImage(f,(fw-sw)/2,(fh-sh)/2,sw,sh,x,y,w,h)};
  if(mode==='camara'){if(camF)cover(camF,0,0,W,H);return}
  if(scrF)fit(scrF,0,0,W,H);
  let y0=0;const lw=4;
  const RT=corner==='r',rad=r=>RT?[0,0,0,r]:[0,0,r,0];
  if(mode==='ambos'&&camF){const ar=(camF.displayWidth||16)/(camF.displayHeight||9),bw=360,bh=Math.round(360/ar),rr=colF?0:18,x0=RT?W-bw:0;cx.save();cx.beginPath();cx.roundRect(x0,0,bw,bh,rad(rr));cx.clip();cover(camF,x0,0,bw,bh);cx.restore();cx.lineWidth=lw;cx.strokeStyle='#ffffffdd';cx.beginPath();cx.roundRect(x0+lw/2,lw/2,bw-lw,bh-lw,rad(Math.max(0,rr-lw/2)));cx.stroke();y0=bh-lw}
  if(colF){const c=colC||{x:0,y:0,w:1,h:1},fw=colF.displayWidth,fh=colF.displayHeight,sx=c.x*fw,sy=c.y*fh,sw=Math.max(8,c.w*fw),sh=Math.max(8,c.h*fh);let bw=360,bh=Math.round(bw*sh/sw);const mx=H-y0;if(bh>mx){bh=mx;bw=Math.round(bh*sw/sh)}const x0=RT?W-bw:0;
   cx.save();cx.beginPath();cx.roundRect(x0,y0,bw,bh,rad(18));cx.clip();cx.drawImage(colF,sx,sy,sw,sh,x0,y0,bw,bh);cx.restore();cx.lineWidth=lw;cx.strokeStyle='#ffffffdd';cx.beginPath();cx.roundRect(x0+lw/2,y0+lw/2,bw-lw,bh-lw,rad(18-lw/2));cx.stroke()}}
function encodeNow(force){if(!on||!venc||venc.state!=='configured')return;const ts=tsNow();if(!force&&ts-lastTs<30000)return;if(venc.encodeQueueSize>6)return;
  try{draw()}catch(e){}const f=new VideoFrame(cv,{timestamp:ts});const key=ts-lastKey>=KEYUS;if(key)lastKey=ts;try{venc.encode(f,{keyFrame:key})}catch(e){post('err',{m:'venc '+e.message})}f.close();lastTs=ts;lastEnc=ts}
async function pump(stream,kind){const rd=stream.getReader();for(;;){let r;try{r=await rd.read()}catch(e){break}if(r.done)break;const f=r.value;
  if(kind==='cam'){if(camF)camF.close();camF=f;encodeNow(false)}else{if(scrF)scrF.close();scrF=f;encodeNow(false)}}
  if(kind==='cam'){if(camF){try{camF.close()}catch(e){}camF=null}post('camgone',{})}else{if(scrF){try{scrF.close()}catch(e){}scrF=null}}}
async function pumpCol(stream){const rd=stream.getReader();colRd=rd;for(;;){let r;try{r=await rd.read()}catch(e){break}if(r.done)break;if(colRd!==rd){r.value.close();break}if(colF)colF.close();colF=r.value;encodeNow(false)}
  if(colRd===rd){if(colF){try{colF.close()}catch(e){}colF=null}colRd=null;post('colgone',{})}}
async function pumpAudio(stream){const rd=stream.getReader();for(;;){let r;try{r=await rd.read()}catch(e){break}if(r.done)break;const ad=r.value;
  if(!on||!aenc||aenc.state!=='configured'){ad.close();continue}
  if(aBase<0)aBase=tsNow();const n=ad.numberOfFrames,nc=Math.min(ad.numberOfChannels,ch);const data=new Float32Array(n*ch);
  for(let c=0;c<ch;c++){const pl=new Float32Array(n);try{ad.copyTo(pl,{planeIndex:Math.min(c,nc-1),format:'f32-planar'})}catch(e){}data.set(pl,c*n)}
  let ts=aBase+Math.round(aSamples/sr*1e6);const exp=tsNow()-Math.round(n/sr*1e6);if(exp-ts>250000){aBase+=exp-ts;ts=exp}aSamples+=n;ad.close();
  if(aenc.encodeQueueSize>20)continue;const a=new AudioData({format:'f32-planar',sampleRate:sr,numberOfFrames:n,numberOfChannels:ch,timestamp:ts,data});try{aenc.encode(a)}catch(e){post('err',{m:'aenc '+e.message})}a.close()}}

async function start(d){mode=d.mode;sr=d.sr||48000;ch=2;acodec=d.acodec;WINDOW=(d.windowMin||12)*60e3;T0=now();wall0=Date.now();on=true;await openDir(d.sid);
  cv=new OffscreenCanvas(W,H);cx=cv.getContext('2d',{alpha:false});
  venc=new VideoEncoder({output:(c,m)=>{if(m&&m.decoderConfig){const dc=m.decoderConfig;vMeta={codec:dc.codec,codedWidth:dc.codedWidth||W,codedHeight:dc.codedHeight||H,description:dc.description?new Uint8Array(dc.description.buffer?dc.description.buffer.slice(0):dc.description).slice(0):null};post('vmeta',{vMeta})}
      const b=new Uint8Array(c.byteLength);c.copyTo(b);
      if(c.type==='key'&&cur&&c.timestamp-cur.ts0>=BLKUS){busy=busy.then(flushBlock).catch(diskErr)}
      pushChunk('v',c.type==='key',c.timestamp,c.duration,b)},error:e=>post('err',{m:'venc '+e.message})});
  venc.configure({codec:d.vcodec,width:W,height:H,bitrate:d.vbr||1200000,framerate:30,latencyMode:'quality',avc:{format:'avc'}});
  aenc=new AudioEncoder({output:(c,m)=>{if(m&&m.decoderConfig&&!aMeta){const dc=m.decoderConfig;aMeta={codec:dc.codec,sampleRate:dc.sampleRate||sr,numberOfChannels:dc.numberOfChannels||ch,description:dc.description?new Uint8Array(dc.description.buffer?dc.description.buffer.slice(0):dc.description).slice(0):null};post('ameta',{aMeta})}
      const b=new Uint8Array(c.byteLength);c.copyTo(b);pushChunk('a',1,c.timestamp,c.duration,b)},error:e=>post('err',{m:'aenc '+e.message})});
  aenc.configure(acodec==='aac'?{codec:'mp4a.40.2',sampleRate:sr,numberOfChannels:ch,bitrate:96000}:{codec:'opus',sampleRate:sr,numberOfChannels:ch,bitrate:64000});
  if(d.scr)pump(d.scr,'scr');if(d.cam)pump(d.cam,'cam');if(d.aud)pumpAudio(d.aud);
  tick=setInterval(()=>{if(tsNow()-lastEnc>=900000)encodeNow(true)},300);
  /* foto pequeña de lo que se graba cada 15 s, para que el editor IA vea la pantalla */
  const sm=new OffscreenCanvas(384,216),sx=sm.getContext('2d');shot=setInterval(async()=>{if(!on||!cv)return;try{sx.drawImage(cv,0,0,384,216);const b=await sm.convertToBlob({type:'image/jpeg',quality:.55});post('frame',{wall:Date.now(),b})}catch(e){}},15000);
  post('started',{wall0})}

async function stop(){on=false;clearInterval(tick);clearInterval(shot);try{await venc.flush()}catch(e){}try{await aenc.flush()}catch(e){}try{await busy}catch(e){}try{await flushBlock()}catch(e){diskErr(e)}
  try{venc.close()}catch(e){}try{aenc.close()}catch(e){}if(camF)camF.close();if(scrF)scrF.close();if(colF)try{colF.close()}catch(e){}camF=scrF=colF=null;post('stopped',{})}

async function readBlock(m){const fh=await dir.getFileHandle('b'+m.idx);const ah=await fh.createSyncAccessHandle();const sz=ah.getSize();const buf=new Uint8Array(sz);ah.read(buf,{at:0});ah.close();return buf}
async function exportClip(d){const {a,b,name}=d;const B=blocks.filter(m=>m.t1>=a-4000&&m.t0<=b);if(!B.length||!vMeta)return post('exported',{name,ok:false,why:'sin datos'});
  const V=[],A=[];for(const m of B){const buf=await readBlock(m);m.items.forEach(([k,key,ts,dur,off,len])=>{const w=wallOf(ts);(k==='v'?V:A).push({key:!!key,ts,dur,w,data:buf.subarray(off,off+len)})})}
  V.sort((x,y)=>x.ts-y.ts);A.sort((x,y)=>x.ts-y.ts);
  let s=-1;for(let i=0;i<V.length;i++){if(V[i].key&&V[i].w<=a)s=i;if(V[i].w>a)break}if(s<0)s=V.findIndex(v=>v.key);if(s<0)return post('exported',{name,ok:false,why:'sin fotograma clave'});
  const VV=V.slice(s).filter(v=>v.w<=b);if(VV.length<2)return post('exported',{name,ok:false,why:'muy corto'});
  const base=VV[0].ts,end=VV[VV.length-1].ts;const AA=A.filter(x=>x.ts>=base&&x.ts<=end+200000);
  const mux=new Mp4Muxer.Muxer({target:new Mp4Muxer.ArrayBufferTarget(),fastStart:'in-memory',firstTimestampBehavior:'offset',
    video:{codec:'avc',width:vMeta.codedWidth,height:vMeta.codedHeight},
    audio:aMeta?{codec:acodec==='aac'?'aac':'opus',sampleRate:aMeta.sampleRate,numberOfChannels:aMeta.numberOfChannels}:undefined});
  VV.forEach((v,i)=>{const nx=VV[i+1];const dur=nx?nx.ts-v.ts:33333;mux.addVideoChunkRaw(v.data,v.key?'key':'delta',v.ts-base,Math.max(1,dur),i===0?{decoderConfig:{codec:vMeta.codec,codedWidth:vMeta.codedWidth,codedHeight:vMeta.codedHeight,description:vMeta.description||undefined}}:undefined)});
  if(aMeta)AA.forEach((x,i)=>{mux.addAudioChunkRaw(x.data,'key',x.ts-base,Math.max(1,x.dur||20000),i===0?{decoderConfig:{codec:aMeta.codec,sampleRate:aMeta.sampleRate,numberOfChannels:aMeta.numberOfChannels,description:aMeta.description||undefined}}:undefined)});
  mux.finalize();const out=new Uint8Array(mux.target.buffer);
  const cd=await root.getDirectoryHandle('clips',{create:true});const fh=await cd.getFileHandle(name,{create:true});const ah=await fh.createSyncAccessHandle();ah.truncate(0);ah.write(out,{at:0});ah.flush();ah.close();
  post('exported',{name,ok:true,bytes:out.byteLength,dur:(end-base)/1e6,from:wallOf(base),to:wallOf(end)})}
/* recuperar: leer los índices que se guardaron junto a cada bloque */
async function recover(d){await openDir(d.sid);vMeta=d.vMeta?Object.assign({},d.vMeta,{description:d.vMeta.description?new Uint8Array(d.vMeta.description):null}):null;aMeta=d.aMeta?Object.assign({},d.aMeta,{description:d.aMeta.description?new Uint8Array(d.aMeta.description):null}):null;
  acodec=aMeta&&/mp4a/.test(aMeta.codec)?'aac':'opus';blocks=[];
  for await(const [n,h] of dir.entries()){if(!/^b\d+\.json$/.test(n))continue;try{const f=await h.getFile();const m=JSON.parse(await f.text());if(m&&Array.isArray(m.items))blocks.push(m)}catch(e){}}
  blocks.sort((x,y)=>x.idx-y.idx);if(blocks.length){const m=blocks[0];wall0=m.t0-m.ts0/1000}post('recovered',{blocks:blocks.length})}
async function wipe(){for(const m of blocks){try{await dir.removeEntry('b'+m.idx)}catch(e){}try{await dir.removeEntry('b'+m.idx+'.json')}catch(e){}}blocks=[];stats();post('wiped',{})}

onmessage=e=>{const d=e.data||{};
  if(d.t==='start')start(d).catch(err=>post('err',{m:'start '+err.message}));
  else if(d.t==='stop')stop().catch(err=>post('err',{m:'stop '+err.message}));
  else if(d.t==='col'){colC=d.crop||null;if(d.col)pumpCol(d.col)}
  else if(d.t==='colcrop')colC=d.crop||null;
  else if(d.t==='corner')corner=d.c==='r'?'r':'l';
  else if(d.t==='colstop'){const r=colRd;colRd=null;if(r)try{r.cancel()}catch(e){}if(colF){try{colF.close()}catch(e){}colF=null}}
  else if(d.t==='pins'){pins=Array.isArray(d.pins)?d.pins:[];stats()}
  else if(d.t==='export')busy=busy.then(()=>exportClip(d)).catch(err=>post('exported',{name:d.name,ok:false,why:err.message}));
  else if(d.t==='wipe')busy=busy.then(wipe).catch(err=>post('wiped',{err:err.message}));
  else if(d.t==='recover')busy=busy.then(()=>recover(d)).catch(err=>post('recovered',{blocks:0,err:err.message}));
};
