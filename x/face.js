/* detector de caras (MediaPipe Face Landmarker), todo en el propio navegador: no se envía ninguna imagen */
const FACE=(()=>{let fl=null,loading=null;
 async function load(n){if(fl)return fl;if(loading)return loading;
  loading=(async()=>{const {FilesetResolver,FaceLandmarker}=await import('./mp/vision_bundle.mjs');const fs=await FilesetResolver.forVisionTasks(new URL('./mp',location.href).href.replace(/\/$/,''));
   const opt=d=>({baseOptions:{modelAssetPath:new URL('./mp/face_landmarker.task',location.href).href,delegate:d},runningMode:'VIDEO',numFaces:n||3,outputFaceBlendshapes:true,minFaceDetectionConfidence:.4,minFacePresenceConfidence:.4,minTrackingConfidence:.4});
   try{fl=await FaceLandmarker.createFromOptions(fs,opt('GPU'))}catch(e){fl=await FaceLandmarker.createFromOptions(fs,opt('CPU'))}return fl})();
  try{return await loading}finally{loading=null}}
 /* caras de un fotograma: centro, caja y sonrisa (0-1) */
 let lastT=0;
 function detect(video){if(!fl||!(video.videoWidth||video.width))return[];let t=performance.now();if(t<=lastT)t=lastT+1;lastT=t;const r=fl.detectForVideo(video,t);
  return(r.faceLandmarks||[]).map((L,i)=>{let x0=1,y0=1,x1=0,y1=0;L.forEach(p=>{x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y)});
   const B={};((r.faceBlendshapes||[])[i]||{categories:[]}).categories.forEach(c=>B[c.categoryName]=c.score);
   const smile=((B.mouthSmileLeft||0)+(B.mouthSmileRight||0))/2,open=B.jawOpen||0;
   return{cx:(x0+x1)/2,cy:(y0+y1)/2,box:[x0,y0,x1,y1],smile,open,B,L}})}
 return{load,detect}})();
