/* utilidades compartidas de las páginas extra de la Bitácora (x/*.html).
   Dentro de la web van en una capa a pantalla completa y hablan con ella por BSX;
   abiertas sueltas también funcionan, con nombres por defecto. */
const LAB=(()=>{let P=null;try{if(window.parent!==window&&window.parent.BSX)P=window.parent.BSX}catch(e){}
 let S0={};try{S0=JSON.parse(localStorage.getItem('bitacora-sofa-v1')||'{}')}catch(e){}
 const DEF=['Chaves','Isra','Pabliti'];
 const names=()=>{let n=null;try{n=P&&P.names()}catch(e){}if(!n){n=(Array.isArray(S0.names)&&S0.names.length>=2?S0.names:DEF).slice(0,3);while(n.length<3)n.push(DEF[n.length])}return n};
 const all=names().slice();while(all.length<3)all.push(DEF[all.length]);
 let np=0;try{np=P?P.np():0}catch(e){}if(!np)np=+(sessionStorage.getItem('lab_np')||0)||(S0.pl3?3:2);
 const COL=['#ff8a3d','#4fc3ff','#7dff9b'];
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const pick=a=>a[Math.random()*a.length|0];const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
 const players=()=>all.slice(0,np).map((n,i)=>({i,n,c:COL[i]}));
 const setNp=n=>{np=n;try{sessionStorage.setItem('lab_np',n)}catch(e){}try{P&&P.setNp&&P.setNp(n)}catch(e){}};
 const npUI=(el,onChange)=>{const draw=()=>{el.innerHTML=`<div class="row">${[2,3].map(n=>`<button data-np="${n}" class="${np===n?'on':''}">${n===2?esc(all[0])+' y '+esc(all[1]):'Los tres (con '+esc(all[2])+')'}</button>`).join('')}</div>`;el.querySelectorAll('[data-np]').forEach(b=>b.onclick=()=>{setNp(+b.dataset.np);draw();onChange&&onChange()})};draw()};
 let AC=null;const ac=()=>{if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();return AC};
 /* sonidos de media/x: se cargan una vez y se guardan decodificados */
 const BUF={};const buf=async k=>{if(BUF[k])return BUF[k];const r=await fetch('../media/x/'+k+'.mp3');if(!r.ok)throw new Error('falta '+k);BUF[k]=await ac().decodeAudioData(await r.arrayBuffer());return BUF[k]};
 const close=()=>{try{if(P){P.close();return}}catch(e){}location.href='./'};
 /* apuntar algo en la noche (para el historial y la gala) */
 const add=e=>{try{P&&P.add(e)}catch(x){}};
 const mic=async()=>{try{if(P&&P.mic)return await P.mic()}catch(e){}return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:true,autoGainControl:true}})};
 const cam=async()=>{try{if(P&&P.cam)return await P.cam()}catch(e){}return navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'},audio:false})};
 /* botón ↩️ de arriba: dentro de la web cierra la capa */
 addEventListener('DOMContentLoaded',()=>{const a=document.querySelector('.top a, .hud a');if(a&&P){a.textContent='↩️ Volver';a.href='#';a.onclick=e=>{e.preventDefault();close()}}});
 addEventListener('keydown',e=>{if(e.key==='Escape'&&P&&!document.fullscreenElement)close()});
 return{names:all,get np(){return np},players,setNp,npUI,COL,esc,pick,shuffle,ac,buf,close,add,mic,cam,host:P}})();
