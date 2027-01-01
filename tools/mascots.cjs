// Original procedural public demo assets. Offline, silent, no camera or microphone.
const fs=require('node:fs');
const {chromium}=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run']});
 try{
 const page=await browser.newPage();
 const data=await page.evaluate(async()=>{
 const c=document.createElement('canvas'),g=c.getContext('2d');c.width=c.height=512;
 function oval(x,y,w,h,color){
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill()
 }
 function shell(x,y,w,h,r,colors){
  const a=g.createLinearGradient(x,y,x+w*.35,y+h);
  colors.forEach((v,i)=>a.addColorStop(i/(colors.length-1),v));
  g.fillStyle=a;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()
 }
 function frame(t,v,role,icon=false){
  g.clearRect(0,0,512,512);
  if(!icon){g.fillStyle='#00ff00';g.fillRect(0,0,512,512)}
  const accent=v?'#ffc481':'#a997ff',light=v?'#ffb988':'#89e6ff';
  const metal=['#ffffff','#eee9ff',accent,'#51418c'];
  const ink=['#403668','#191435','#14122b'];
  const k=Math.sin(t),blink=Math.max(.08,Math.min(1,(1-Math.cos(t-2))*33));
  g.save();g.translate(256,221+9*k);
  if(icon){g.translate(0,35);g.scale(1.47,1.47)}
  if(!icon){
   oval(0,229,88+5*k,8,'#6352b6');
   shell(-73,84,146,108,52,metal);shell(-48,99,96,66,32,ink);
   for(let i=-2;i<=2;i++){const h=role===1?13+9*Math.sin(i+6*t):6+4*Math.sin(i+t);shell(i*12-3,132-h,6,h*2,3,[light,accent])}
   for(const dir of [-1,1]){g.save();g.translate(dir*108,134+5*Math.cos(t));g.rotate(-dir*(.45+.14*k));shell(-20,-38,40,76,20,metal);g.restore()}
  }
  g.rotate(.048*k);
  for(const d of [-1,1]){
    shell(d*128-27,-34,54,82,25,['#dcd2ff',accent,'#433182']);
    shell(d*144-6,-14,12,42,5,[light,'#fff']);
  }
  if(v){for(const d of [-1,1]){g.save();g.translate(d*91,-76);g.rotate(d*.42);shell(-25,-54,50,93,25,metal);shell(-13,-42,26,58,13,ink);g.restore()}}
  else {shell(-4,-129,8,48,4,metal);oval(0,-129,15,15,accent);oval(-3,-134,6,6,'#fff')}
  shell(-133,-98,266,209,85,metal);
  shell(-116,-72,232,154,64,['#8c7ac4','#463377','#fff']);
  shell(-113,-69,226,147,62,ink);
  g.translate(5*Math.sin(t),0);
  for(const d of [-1,1]){
   g.shadowColor=light;g.shadowBlur=14;
   oval(d*46,-3,10,(22+3*k)*blink,light);
   g.shadowBlur=0;oval(d*68,24,11,4,'#e093c0')
  }
  g.strokeStyle=light;g.lineWidth=5;g.lineCap='round';
  if(role===1)oval(0,22,10,9+6*Math.sin(7*t),light);
  else {g.beginPath();g.arc(0,12,14,.18*Math.PI,.82*Math.PI);g.stroke()}
  if(role===2)for(let j=0;j<3;j++)oval((j-1)*12,-45,3,3,Math.sin(t*3+j)>0?'#fff':accent);
  g.restore();
 }
 const out={};
 frame(0,0,0,true);
 out['avatar1.png']=c.toDataURL().split(',')[1];out['maya32.webp']=c.toDataURL('image/webp').split(',')[1];
 const sm=document.createElement('canvas');sm.width=sm.height=256;sm.getContext('2d').drawImage(c,0,0,256,256);out.icon=sm.toDataURL().split(',')[1];
 const format='video/webm;codecs=vp9';
 if(!MediaRecorder.isTypeSupported(format))throw Error('Use a Chrome build supporting VP9 in WebM');
 for(const v of [0,1])for(const role of (v?[0,1]:[0,1,2])){
  const parts=[],stream=c.captureStream(24),rec=new MediaRecorder(stream,{mimeType:format,videoBitsPerSecond:800000});
  rec.ondataavailable=e=>parts.push(e.data);
  const done=new Promise(resolve=>rec.onstop=resolve);
  rec.start();
  for(let i=0;i<72;i++){frame(i*Math.PI/36,v,role);await new Promise(r=>setTimeout(r,42))}
  rec.stop();await done;stream.getTracks().forEach(t=>t.stop());
  const f='clips/'+(v?'avatar2/':'')+['listening','speaking','working'][role]+'.webm';
  out[f]=await new Promise(r=>{const reader=new FileReader();reader.onload=()=>r(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(parts))});
 }
 return out
 });
 for(const [file,value] of Object.entries(data)){
  let b=Buffer.from(value,'base64');
  if(file==='icon'){
   const h=Buffer.alloc(22);h[2]=1;h[4]=1;h[10]=1;h[12]=32;h.writeUInt32LE(b.length,14);h[18]=22;
   fs.writeFileSync('public/avatar1.ico',Buffer.concat([h,b]));
  }else fs.writeFileSync('public/'+file,b);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
