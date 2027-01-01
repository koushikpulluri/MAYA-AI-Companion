// Optional headless renderer test with simulated desktop, microphone, IPC and frames.
const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(require('path').join(require('os').tmpdir(),'maya-screen-'));
const store=require('../dist/desktop/memory.cjs').memoryStore(dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()});
const c=require('../dist/desktop/conversation.cjs').conversation(dir,store);
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
try{
 const p=await browser.newPage({viewport:{width:920,height:620}});p.setDefaultTimeout(5000);
 await p.exposeFunction('memoryTest',a=>c.request(a));
 require.cache[require.resolve('../node_modules/electron')]={loaded:true,exports:{globalShortcut:{register:()=>true,unregister(){}},dialog:{showOpenDialog:async()=>({filePaths:[require('path').resolve(dir)]})}}};
 const a=require('../dist/desktop/automation.cjs').automation({show(){},isMinimized:()=>false});
 await p.exposeFunction('requestAuto',r=>a.request(r));
 await p.exposeFunction('changeAvatar',require('../dist/desktop/avatar.cjs').avatarStore(dir));
 await p.addInitScript(()=>window.maya={planner:async()=>({items:[],now:Date.now()}),onPlanner:()=>()=>{},listen:()=>()=>{},auto:r=>window.requestAuto(r),memoryNote:()=>()=>{},memories:a=>window.memoryTest(a),avatar:v=>window.changeAvatar(v),halt:()=>()=>{},theme:async()=>'dark',profiles:async()=>({first:false,profiles:[]})});
 const server=require('http').createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(/^\/clips\/(avatar2\/)?(listening|speaking|working)\.webm$/.test(path)){const buf=fs.readFileSync('dist'+path);const start=Number(req.headers.range?.match(/bytes=(\d+)/)?.[1]||0);res.writeHead(206,{'Content-Type':'video/webm','Content-Range':'bytes '+start+'-'+(buf.length-1)+'/'+buf.length,'Accept-Ranges':'bytes','Content-Length':buf.length-start});return res.end(buf.subarray(start))}
 if(!/^\/(index.html|voice-frame.js|assets\/[\w.-]+|maya32.webp|avatar1.png|avatar1.ico)$/.test(path)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('css')?'text/css':path.endsWith('png')?'image/png':path.endsWith('ico')?'image/x-icon':path.endsWith('webp')?'image/webp':'text/html');res.end(fs.readFileSync('dist'+path))
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));server.unref();
 await p.goto('http://127.0.0.1:'+server.address().port+'/index.html');
 const click=name=>p.getByRole('button',{name,exact:true}).click();


 const ready=async n=>p.waitForSelector('.clip[data-avatar="'+n+'"][data-ready="true"]',{timeout:12000});
 await ready(2);await click('Settings');await click('Character');
 assert.equal(await p.locator('.avatarChoice [role=group] button').count(),2);
 assert.equal(await p.locator('dialog canvas,#import,#mini').count(),0);
 await click('Avatar 1');await ready(1);await click('Avatar 2');await ready(2);await click('Close panel');await p.waitForTimeout(600);
 await p.evaluate(()=>{
   window.contexts=[];window.AudioContext=class extends AudioContext{constructor(opts){super(opts);contexts.push(this);this.peak=0}
   createBufferSource(){
     const src=super.createBufferSource(),meter=this.createAnalyser();src.connect(meter);
     const v=new Float32Array(meter.fftSize);
     const timer=setInterval(()=>{meter.getFloatTimeDomainData(v);this.peak=Math.max(this.peak,...v)},15);
     src.addEventListener('ended',()=>clearInterval(timer));
     return src;
   }}; window.ops=[];window.frameCount=0;
   Object.assign(window.maya,{
     profiles:async()=>({first:false,active:'fake',profiles:[]}),
     talk:async()=>({continuous:true,interrupt:true,background:true,wake:false}),
     background:async mode=>mode!=='minimized',microphone:async v=>v,
     listen:cb=>{window.emit=cb;return ()=>{}},
     live:async(op,id)=>{if(op==='audio')frameCount++;else ops.push(op);
       if(op==='duplex'){window.sid=id;emit(id,{kind:'ready'})}return true}
   });
   navigator.mediaDevices.getUserMedia=async()=>{const ctx=new AudioContext();const d=ctx.createMediaStreamDestination();const osc=ctx.createOscillator();const gain=ctx.createGain();gain.gain.value=0;osc.connect(gain);gain.connect(d);osc.start();return d.stream};
 });



 await p.evaluate(()=>{
   window.shots=0;window.colour='red';window.assists=0;
   maya.screen=async a=>{
     if(a.op==='list')return [{id:'synthetic',display:'abc',name:'Screen 1',thumb:new Uint8Array()}];
     if(a.op==='grab'){let c=document.createElement('canvas');let ctx=c.getContext('2d');ctx.fillStyle=colour;ctx.fillRect(0,0,300,150);return new Uint8Array(await (await new Promise(r=>c.toBlob(r,'image/jpeg'))).arrayBuffer())}
     if(a.op==='frame')shots++;
     if(a.op==='assist')assists++;
     return true;
   }
 });
 const pageErrors=[];p.on('pageerror',e=>pageErrors.push(e.message));
 await click('Talk');await p.waitForFunction(()=>frameCount>2);
 await click('Share Screen');await click('Deny');assert.equal(await p.evaluate(()=>shots+assists),0);
 await click('Share Screen');await click('Allow Screen 1');
 await p.waitForFunction(()=>shots===1);
 await p.waitForTimeout(3400);
 assert.equal(await p.evaluate(()=>shots),1,'unchanged frame should not be uploaded twice');
 await click('Pause');await click('Resume');await p.waitForFunction(()=>shots===2);
 await p.evaluate(()=>{window.colour='green';Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});
 await p.waitForFunction(()=>shots===3);
 await p.locator('nav [aria-label="Stop sharing"]').click();
 await click('Share Screen');await p.waitForFunction(()=>shots===4);
 assert.equal(await p.evaluate(()=>assists),3);
 await p.locator('nav [aria-label="Stop sharing"]').click();
 await p.evaluate(()=>{
   Object.defineProperty(document,'hidden',{get:()=>false});
   document.dispatchEvent(new Event('visibilitychange'));
   const original=maya.screen;
   maya.screen=a=>a.op==='list'?Promise.resolve([{id:'other',display:'xyz',name:'Screen 2',thumb:new Uint8Array()}]):original(a);
   navigator.mediaDevices.getUserMedia=async()=>{
     const c=document.createElement('canvas');c.width=320;c.height=240;
     const ctx=c.getContext('2d');const stream=c.captureStream(10);
     window.cameraTrack=stream.getVideoTracks()[0];
     ctx.fillStyle='orange';ctx.fillRect(0,0,320,240);
     return stream;
   };
 });
 await click('Share Screen');await click('More options');await click('Camera');await click('Preview');
 await p.locator('canvas[aria-label="Selected screen preview"]').waitFor();
 assert.equal(await p.evaluate(()=>shots),4);
 await click('Start sharing');
 await p.waitForFunction(()=>shots===5);
 await p.locator('nav [aria-label="Stop sharing"]').click();
 await p.waitForFunction(()=>cameraTrack.readyState==='ended');
 console.log('Synthetic camera preview, live frame and release passed');
 assert.deepEqual(pageErrors,[]);
 console.log('Passed deny, allow, pause/resume, hidden frame change, stop, reconnect, stop.');
 }finally{await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
