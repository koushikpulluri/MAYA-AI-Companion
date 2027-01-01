export const roles=['listening','speaking','working'] as const;
export type Clip=typeof roles[number];
export type Motion=Clip|'idle';
export function motionFor(state:string,working=false):Motion{
  if(state==='Speaking')return 'speaking';
  if(working)return 'working';
  return state==='Listening'?'listening':'idle';
}

// Remove green spill from compressed edges while preserving warm skin and dark hair.
export function keyGreen(p:Uint8ClampedArray){
  for(let i=0;i<p.length;i+=4){
    const g=p[i+1]!, other=Math.max(p[i]!,p[i+2]!);
    const excess=g-other;
    if(excess<=7)continue;
    p[i+1]=other+5;
    p[i+3]=Math.max(0,255-(excess-7)*3.6);
  }
}

export function videoElement(){
  const v=document.createElement('video');
  v.muted=true;v.defaultMuted=true;v.volume=0;v.playsInline=true;v.preload='auto';
  return v;
}
export function release(v:HTMLVideoElement){
  v.onerror=null;v.pause();v.removeAttribute('src');v.load();
}

export function clipStore(role:Clip,file?:File|null):Promise<File|undefined>{
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('maya-animation',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('clips');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('clips',file===undefined?'readonly':'readwrite');
      const store=tx.objectStore('clips');
      const op=file===undefined?store.get(role):file?store.put(file,role):store.delete(role);
      tx.oncomplete=()=>{db.close();resolve(file===undefined?op.result:file)};
      tx.onabort=()=>{db.close();reject(tx.error)};
    };
  });
}

export async function validateClip(file:File){
  if(!/\.(mp4|webm)$/i.test(file.name)||!file.size||file.size>48*1024*1024)throw Error('Choose an MP4 or WebM up to 48 MB.');
  const v=videoElement(),url=URL.createObjectURL(file);
  try{
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Video took too long to open.')),10000);
      v.onloadeddata=()=>{clearTimeout(timer);resolve()};
      v.onerror=()=>{clearTimeout(timer);reject(Error('Cannot decode this clip.'))};
      v.src=url;
    });
    if(!Number.isFinite(v.duration)||v.duration<1||v.duration>60||v.videoWidth>1920||v.videoHeight>1080||
      Math.abs(v.videoWidth/v.videoHeight-16/9)>.03)throw Error('Use landscape 16:9 video, 1–60 seconds, up to 1080p.');
  }finally{release(v);URL.revokeObjectURL(url)}
}
