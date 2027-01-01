// Optional headless renderer test with simulated desktop, microphone, IPC and frames.
const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(require('path').join(require('os').tmpdir(),'maya-screen-'));
const store=require('../dist/desktop/memory.cjs').memoryStore(dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()});
const c=require('../dist/desktop/conversation.cjs').conversation(dir,store);
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-breakpad','--disable-crash-reporter','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
try{
 const p=await browser.newPage({viewport:{width:920,height:620}});p.setDefaultTimeout(5000);
 await p.exposeFunction('memoryTest',a=>c.request(a));
 require.cache[require.resolve('../node_modules/electron')]={loaded:true,exports:{globalShortcut:{register:()=>true,unregister(){}},dialog:{showOpenDialog:async()=>({filePaths:[require('path').resolve(dir)]})}}};
 const a=require('../dist/desktop/automation.cjs').automation({show(){},isMinimized:()=>false});
 await p.exposeFunction('requestAuto',r=>a.request(r));
 await p.exposeFunction('changeAvatar',require('../dist/desktop/avatar.cjs').avatarStore(dir));
 const agenda=require('../dist/desktop/planner.cjs').planner(dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()});
 await p.exposeFunction('organize',a=>agenda.request(a));
 await p.addInitScript(()=>window.maya={erase:async scope=>{window.removeScope=scope;return false},onDesk:cb=>{window.listeners??=new Set();window.listeners.add(cb);return ()=>window.listeners.delete(cb)},desk:async a=>({mode:a.mode||'Assistant',configured:false,history:[],paused:0,until:0,problem:''}),startup:async v=>{if(v!==undefined)window.mockStart=v;return !!window.mockStart},whatsapp:async a=>a.op==='named'?{named:a.enabled,allowed:true,state:'open'}:a.op==='lookup'?{named:true,allowed:true,state:'open',line:'Repu meeting ki vastava?'}:({allowed:a.op==='consent'||a.op==='confirm',linked:a.op==='confirm',state:'open'}),listen:()=>()=>{},study:async a=>a.op==='recent'?{query:'',sources:[],notice:''}:{query:a.query,sources:[{provider:'Wikipedia',title:'PWM',detail:'Pulse width modulation',url:'https://en.wikipedia.org/?curid=53'}],notice:''},background:async()=>false,planner:a=>window.organize(a),auto:r=>window.requestAuto(r),memoryNote:()=>()=>{},memories:a=>window.memoryTest(a),avatar:v=>window.changeAvatar(v),halt:()=>()=>{},theme:async()=>'dark',profiles:async()=>({first:false,profiles:[]})});
 const server=require('http').createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(/^\/clips\/(avatar2\/)?(listening|speaking|working)\.webm$/.test(path)){const buf=fs.readFileSync('dist'+path);const start=Number(req.headers.range?.match(/bytes=(\d+)/)?.[1]||0);res.writeHead(206,{'Content-Type':'video/webm','Content-Range':'bytes '+start+'-'+(buf.length-1)+'/'+buf.length,'Accept-Ranges':'bytes','Content-Length':buf.length-start});return res.end(buf.subarray(start))}
 if(!/^\/(index.html|voice-frame.js|assets\/[\w.-]+|maya32.webp|avatar1.png|avatar1.ico)$/.test(path)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('css')?'text/css':path.endsWith('png')?'image/png':path.endsWith('ico')?'image/x-icon':path.endsWith('webp')?'image/webp':'text/html');res.end(fs.readFileSync('dist'+path))
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));server.unref();
 const benchmark=process.argv.includes('--performance');
 if(benchmark)await p.addInitScript(()=>{
   const proto=CanvasRenderingContext2D.prototype,read=proto.getImageData;
   window.counts={pixels:0,frames:0,polls:0};
   proto.getImageData=function(...a){
    window.counts.frames++;window.counts.pixels+=a[2]*a[3];
    return read.apply(this,a);
   };
   window.addEventListener('DOMContentLoaded',()=>{
    window.listeners8=new Set();
    window.maya.listen=cb=>{window.listeners8.add(cb);return ()=>window.listeners8.delete(cb)};
    const auto=window.maya.auto;
    window.maya.auto=a=>{if(a.op==='state')window.counts.polls++;return auto(a)};
   });
 });
 const start=Date.now();
 await p.goto('http://127.0.0.1:'+server.address().port+'/index.html');
 const click=name=>p.getByRole('button',{name,exact:true}).click();


 const ready=async n=>p.waitForSelector('.clip[data-avatar="'+n+'"][data-ready="true"]',{timeout:12000});

 if(process.argv.includes('--screenshots')){
   await p.emulateMedia({colorScheme:'dark'});
   await p.setViewportSize({width:1240,height:760});await ready(2);
   const shot=async name=>p.screenshot({path:'docs/images/'+name+'.jpg',quality:91,animations:'disabled'});
   await shot('companion');
   await click('Planner');await click('+ New task');
   await p.getByLabel('Title',{exact:true}).fill('Test the pulse sensor');await click('Save');
   await p.getByText('Test the pulse sensor').waitFor();await shot('planner');
   await click('Settings');await click('Replay app tour');await p.locator('.mayaTour').waitFor();await shot('tour');
   return;
 }
 if(benchmark){
  await ready(2);
  const startup=Date.now()-start;
  const metrics=await p.evaluate(async()=>{
    const video=Array.from(performance.getEntriesByType('resource')).filter(x=>x.name.endsWith('.webm')).map(x=>x.name.split('/').pop());
    const t=performance.now();window.counts={pixels:0,frames:0,polls:0};
    await new Promise(done=>setTimeout(done,6000));
    return {...window.counts,video,ms:Math.round(performance.now()-t)};
  });
  console.log(JSON.stringify({startup,...metrics}));
  assert.ok(metrics.frames>0);
  assert.ok(metrics.polls<=8,'Too many idle state requests');
  assert.ok(metrics.pixels/metrics.frames<720*720,'Expected proportional resolution at 920x620');
  await p.evaluate(()=>window.listeners8.forEach(cb=>cb('animation',{kind:'pause'})));
  await p.waitForTimeout(250);
  const frozen=await p.evaluate(()=>counts.frames);
  await p.waitForTimeout(500);
  assert.equal(await p.evaluate(()=>counts.frames),frozen,'minimized avatar continued rendering');
  await p.evaluate(()=>window.listeners8.forEach(cb=>cb('animation',{kind:'resume'})));
  await p.waitForFunction(n=>counts.frames>n,frozen);
  console.log('Main avatar paused and resumed');
  await p.setViewportSize({width:1536,height:1000});
  await p.waitForFunction(()=>document.querySelector('.clip').width===720);
  console.log('Restored full canvas resolution');
  await click('Settings');await click('Character');
  for(const n of [1,2,1,2,1,2]){
    await click('Avatar '+n);await ready(n);
    assert.equal(await p.locator('.clip').count(),1);
  }
  await click('Close panel');
  const frames=await p.evaluate(async()=>{
    window.counts.frames=0;await new Promise(done=>setTimeout(done,1500));return counts.frames;
  });
  assert.ok(frames>0&&frames<=50,'Expected a single active 24 fps clip');
  console.log('Six avatar switches, single active clip, frames in 1.5s:',frames);
  return;
 }
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await click('Settings');const toggle=p.getByRole('switch',{name:/Launch MAYA/});
 await toggle.click();await p.waitForSelector('.launch [aria-checked=true]');
 await toggle.click();await p.waitForSelector('.launch [aria-checked=false]');
 await p.locator('dialog .tabs').getByRole('button',{name:'System',exact:true}).click();
 await p.getByText('Delete local data',{exact:true}).click();
 for(const [button,scope] of [['Delete memories','memories'],['Clear Planner','planner'],['Reset MAYA','all']]){
  await click(button);await p.getByText('Cancelled. No data was deleted.').waitFor();
  assert.equal(await p.evaluate(()=>window.removeScope),scope);
 }
 console.log('Privacy actions and cancellation passed');
 await click('WhatsApp');const accept=p.getByRole('button',{name:'Agree and open WhatsApp'});
 await accept.waitFor();assert.equal(await accept.isDisabled(),true);
 for(const input of await p.locator('.wa input[type=checkbox]').all())await input.check();
 await accept.click();await click('I see my chats');
 await p.getByLabel('Message text').fill('Rahul: Repu 10 AM meeting ki vastava?');
 await p.getByText(/Tenglish .likely/).waitFor();
 await click('Draft reply');assert.match(await p.getByLabel('Reply draft').inputValue(),/confirm cheyyali/);
 await p.getByLabel('Message text').fill('Ravi: OTP 123456');
 await p.getByText(/Sensitive details detected/).waitFor();
 assert.equal(await p.getByLabel('Reply draft').count(),0);
 assert.equal(await p.getByRole('button',{name:'AI suggestion'}).count(),0);
 await p.evaluate(()=>window.listeners.forEach(cb=>cb({op:'lookup',name:'Alex Quinn',reply:true})));
 await p.getByText(/Enable above to look up/).waitFor();
 await p.getByRole('checkbox',{name:/open a chat by name/}).check();
 await p.getByText('Draft for Alex Quinn').waitFor();
 for(const style of ['Professional','Warm','Neutral','Casual','Auto']){
  const b=p.getByRole('group',{name:'Reply style'}).getByRole('button',{name:style,exact:true});
  await b.click();assert.equal(await b.getAttribute('aria-pressed'),'true');
 }
 await click('Busy');await p.getByText(/Business API not configured/).waitFor();await click('Cancel');
 await click('Disconnect');await click('Clear local session');await accept.waitFor();
 assert.equal(await accept.isDisabled(),true);
 console.log('Launch switch, consent, WhatsApp review and disconnect UI passed');
 await click('Planner');
 for(const [width,height] of [[1536,864],[920,620],[540,430],[390,560]]){
  await p.setViewportSize({width,height});
  for(const name of ['Research','Study','Meetings','Today','Notes','Timers','Reminders','Tasks']){
   await p.locator('.planTabs').getByRole('button',{name,exact:true}).click();
   const issues=await p.locator('.planner').evaluate(panel=>{
    const problems=[];
    if(panel.scrollWidth>panel.clientWidth)problems.push('panel overflow '+(panel.scrollWidth-panel.clientWidth)+' px');
    for(const el of panel.querySelectorAll('input,select,textarea,button,small')){
     if(!el.offsetWidth)continue;
     const box=el.getBoundingClientRect(),parent=el.closest('form,article,.planner');
     const rect=parent.getBoundingClientRect();
     if(box.left<rect.left-1||box.right>rect.right+1)problems.push(el.tagName+' outside card');
    }
    return problems;
   });
   assert.deepEqual(issues,[],name+' at '+width+': '+issues.join(', '));
  }
  console.log('All Planner tabs fit',width,height);
 }
 await p.setViewportSize({width:920,height:620});
 await click('Research');await p.getByLabel('Topic').fill('PWM');await click('Find sources');await click('Save to Notes');
 await click('Notes');await p.getByText(/Pulse width modulation/).waitFor();
 await click('+ New note');await p.locator('.planner textarea').fill('Q1 :: A1\nQ2 :: A2');await click('Save');
 await click('Study');await p.getByLabel('Reference note').selectOption({index:1});
 await click('Show answer');await click('Got it');await click('Show answer');await click('Missed it');
 await p.getByText('You recalled 1 of 2.').waitFor();
 await p.getByLabel('Study language').selectOption('Telugu');await click('Meetings');
 await p.getByLabel('Meeting goal').fill('Demo');await p.getByLabel('Agenda and decisions').fill('Ship prototype');await click('Save minutes');
 await p.getByText('Saved in Notes.').waitFor();
 await p.reload();await click('Planner');await click('Study');assert.equal(await p.getByLabel('Study language').inputValue(),'Telugu');
 await click('Notes');await p.getByText(/Ship prototype/).waitFor();
 for(let i=0;i<3;i++){await p.getByRole('button',{name:'Delete',exact:true}).first().click();await click('Delete now')}
 await click('Close panel');console.log('Research, saved sources, cards, meeting notes and preference persistence passed');
 await click('Planner');await click('+ New task');await p.getByLabel('Title',{exact:true}).fill('Study');await click('Save');
 await click('Complete');await click('Show closed');await click('Reopen');
 await click('Notes');await click('+ New note');await p.locator('.planner textarea').fill('Maya ideas');await click('Save');
 await click('Edit');await p.locator('.planner textarea').fill('Revised idea');await click('Save');
 await p.reload();await click('Planner');await click('Notes');await p.getByText('Revised idea').waitFor();
 await click('Delete');await click('Delete now');await click('Timers');await click('+ New timer');await p.getByLabel('Unit').selectOption('1');await p.getByLabel('Duration').fill('1');await click('Start timer');
 await p.waitForTimeout(1300);assert.equal(agenda.tick().length,1);
 await click('Close panel');await p.reload();await p.locator('.planAlert').click();await click('Snooze…');await p.getByLabel('Snooze unit').selectOption('1');await p.getByLabel('Snooze duration').fill('15');await click('Snooze');
 await click('Timers');await click('Cancel timer');await click('Close panel');
 console.log('Tasks, notes, persistence, timer, alert and snooze passed');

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
 p.on('pageerror',console.log);
 const talkButton=p.locator('#talk'),muteButton=p.locator('.micSwitch');
 assert.equal(await talkButton.innerText(),'Talk');
 assert.equal(await muteButton.innerText(),'Mic off');
 await click('Talk');await p.waitForFunction(()=>frameCount>2);
 assert.equal(await talkButton.innerText(),'End');
 await click('Mute mic');
 assert.equal(await muteButton.innerText(),'Unmute mic');
 assert.equal(await talkButton.innerText(),'End');
 await click('Unmute mic');
 assert.equal(await muteButton.innerText(),'Mute mic');
 console.log('Distinct Talk, End, Mute mic and Unmute mic controls passed');

 await p.evaluate(()=>emit(sid,{kind:'caption',text:'One sentence. Another sentence.'}));
 const cap=p.locator('.captionBox');await cap.waitFor();assert.equal(await cap.innerText(),'Another sentence.');
 const initial=await cap.evaluate(el=>el.clientWidth);
 const grip=await cap.locator('button').boundingBox();
 await p.mouse.move(grip.x+7,grip.y+7);await p.mouse.down();await p.mouse.move(grip.x+57,grip.y+15);await p.mouse.up();
 assert.ok(await cap.evaluate(el=>el.clientWidth)>initial);
 await p.evaluate(()=>emit(sid,{kind:'boundary'}));await cap.waitFor({state:'hidden'});
 await p.evaluate(()=>emit(sid,{kind:'caption',text:'Hi'}));await cap.waitFor();assert.ok(await cap.evaluate(el=>el.clientWidth)>initial);
 await p.evaluate(()=>emit(sid,{kind:'interrupted'}));await cap.waitFor({state:'hidden'});
 await p.addInitScript(()=>{window.zoomCommands=[];window.companion={command:op=>window.zoomCommands.push(op),listen:cb=>cb({phase:'Speaking',busy:true,caption:'Floating captions',subtitle:true,due:1})}});
 for(const width of [480,700,1050,1500]){
   await p.setViewportSize({width,height:650});
   await p.locator('header nav').waitFor();
   assert.ok(await p.evaluate(()=>[...document.querySelectorAll('header nav button')].every(b=>b.getBoundingClientRect().right<=innerWidth-145)));
   assert.equal(await p.getByRole('button',{name:'Type',exact:true}).count(),0);
   await p.waitForFunction(()=>Math.abs(document.querySelector('.composer').getBoundingClientRect().width-Math.min(455,innerWidth*.44))<1);
   console.log('Checked voice controls at',width);
   assert.ok(await p.locator('.composer').evaluate(b=>b.getBoundingClientRect().left>=innerWidth/2&&b.scrollWidth<=b.clientWidth));
   for(const mode of ['Light','Dark','System'])await p.locator('.themes [title="'+mode+'"]').click();
   assert.ok(await talkButton.evaluate(b=>b.offsetWidth>b.offsetHeight && b.scrollWidth<=b.clientWidth && b.contains(document.elementFromPoint(b.getBoundingClientRect().left+20,b.getBoundingClientRect().top+20))));
   assert.ok(await muteButton.evaluate(b=>b.scrollWidth<=b.clientWidth));
 }
 const composer=p.locator('.composer');
 async function dragBar(selector,dx,dy){
   const b=await composer.locator(selector).boundingBox();
   await p.mouse.move(b.x+5,b.y+8);await p.mouse.down();
   await p.mouse.move(b.x+5+dx,b.y+8+dy,{steps:5});await p.mouse.up();
 }
 const initialBar=await composer.boundingBox();
 await dragBar('.barGrip',-600,-100);
 await dragBar('.barResize',100,0);
 const moved=await composer.boundingBox();
 assert.ok(moved.x<initialBar.x-590&&moved.y<initialBar.y-90&&moved.width>initialBar.width+90);
 await p.reload();await composer.waitFor();
 assert.deepEqual(await composer.boundingBox(),moved);
 await p.setViewportSize({width:540,height:430});
 await p.waitForFunction(()=>document.querySelector('.composer').getBoundingClientRect().right<=innerWidth);
 await click('Settings');await click('Reset message bar');
 await p.waitForFunction(()=>document.querySelector('.composer').getBoundingClientRect().left>=innerWidth/2);
 await click('Settings');await click('Replay app tour');
 await click('Next');await click('Back');await click('Skip tour');
 await p.evaluate(()=>localStorage.setItem('maya.tour','pending'));
 await p.reload();
 for(let i=0;i<4;i++)await click('Next');
 await click('Done');
 assert.equal(await p.evaluate(()=>localStorage.getItem('maya.tour')),null);
 await p.reload();await composer.waitFor();assert.equal(await p.locator('.mayaTour').count(),0);
 console.log('Move, resize, restart, clamp, reset and tour navigation passed');
 const setup=await browser.newPage({viewport:{width:466,height:660}});
 await setup.addInitScript(()=>{
   window.close=()=>{window.closedBySetup=true};
   window.maya={profiles:async a=>{window.last=a;return {first:a.op==='list',secure:true,active:null,profiles:[]}}};
 });
 await setup.goto('http://127.0.0.1:'+server.address().port+'/index.html#setup');
 await setup.locator('.intro input[maxlength]').fill('Mira');
 assert.equal(await setup.getByText('Avatar 2').getAttribute('aria-pressed'),'true');
 await setup.getByText('Avatar 1').click();
 await setup.getByText('Avatar 2').click();
 await setup.locator('.intro select').selectOption('Zephyr');
 await setup.locator('#setup-next').click();
 await setup.locator('#offline').click();
 assert.deepEqual(await setup.evaluate(()=>window.last),{op:'offline',intro:{name:'Mira',avatar:'video2',voice:'Zephyr',natural:false}});
 await setup.waitForFunction(()=>window.closedBySetup&&localStorage.getItem('maya.tour')==='pending',{},{timeout:4000});
 await setup.close();
 console.log('Right composer, navigation, theme buttons and setup passed');
 await p.setViewportSize({width:290,height:418});
 await p.goto(p.url()+'#companion');await p.reload();
 for(const label of ['Increase avatar size','Decrease avatar size','Reset avatar size'])await click(label);
 assert.deepEqual(await p.evaluate(()=>zoomCommands.filter(s=>['grow','shrink','defaultSize'].includes(s))),['grow','shrink','defaultSize']);
 console.log('Floating size controls passed');
 const float=p.locator('.floatText');await float.waitFor();
 const handle=await float.locator('button').boundingBox();const before=await float.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
 await p.mouse.move(handle.x+8,handle.y+8);await p.mouse.down();await p.mouse.move(handle.x+10,handle.y+42);await p.mouse.up();
 assert.ok(await float.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))>before);
 await p.locator('.floatAlarm').waitFor();console.log('Floating subtitles and due indicator passed');
 const chat=await browser.newPage();
 const {lookupChat,chatStep}=require('../dist/desktop/chatLookup.cjs');
 await chat.setContent('<div id="side"><div role="textbox" contenteditable="true" style="height:30px"></div><div id="pane-side"><div role="row"><span title="Alex Quinn">Alex Quinn</span></div></div></div><div id="main"><header><span title="Other">Other</span></header><div class="message-in"><span class="selectable-text">Hello Maya</span></div></div>');
 await chat.evaluate(()=>document.querySelector('[role=row]').onclick=()=>document.querySelector('header span').title='Alex Quinn');
 const run=s=>chat.evaluate('('+chatStep.toString()+')('+JSON.stringify(s)+',"Alex Quinn")');
 assert.equal(await lookupChat(run,true,async()=>{}),'Hello Maya');
 await chat.evaluate(()=>document.querySelector('#pane-side').append(document.querySelector('[role=row]').cloneNode(true)));
 assert.equal(await run('match'),'ambiguous');
 console.log('Named chat search, opening, message and duplicate checks passed');
 assert.deepEqual(errors,[]);console.log('Caption drag, saved size, sentence replacement, turn end and interrupt passed');
 }finally{await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
