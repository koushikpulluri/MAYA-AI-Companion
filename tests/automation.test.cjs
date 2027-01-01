const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {initial,groups,validate,local,fileStep,proposal}=require('../dist/desktop/actions.cjs');
const {address}=require('../dist/desktop/webTasks.cjs');
const c={...initial,enabled:true,allowed:Object.keys(groups),root:'work'};
const step=(action,target='',value='',body='')=>({action,target,value,body});
test('permissions and action list fail closed',()=>{
 for(const cfg of [initial,{...initial,enabled:true}])assert.throws(()=>validate([step('open','Notepad')],cfg));
 for(const a of [step('shell','start'),step('volume','101'),step('open','cmd /c echo'),step('website','file://'),step('draft','a@b.in','x\nCc: b','test'),step('send','mail'),step('open','x\u202e')])assert.throws(()=>validate([a],c));
});
test('power, recycle, organize must stand alone and plans are bounded',()=>{
 for(const a of ['restart','shutdown','lock','recycle','organize'])assert.throws(()=>proposal([step('mute'),step(a,'a.txt')],c));
 assert.throws(()=>proposal(Array(9).fill(step('mute')),c));
 assert.equal(proposal([step('open','Notepad'),step('type','Notepad','hello')],c).steps.length,2);
});
test('Gmail address preserves Unicode and cannot insert recipients through body',()=>{
 const u=new URL(address(validate([step('draft','demo@example.com','Study','తెలుగు &to=other@example.com')],c)[0]));
 assert.deepEqual(u.searchParams.getAll('to'),['demo@example.com']);assert.equal(u.searchParams.get('body'),'తెలుగు &to=other@example.com');
 assert.equal(new URL(address(step('google','a&b'))).searchParams.get('q'),'a&b');
});
function tmp(t){const p=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'maya-action-'));t.after(()=>fs.rmSync(p,{recursive:true,force:true}));return p}
test('workspace rejects path traversal, absolute paths, devices and streams',t=>{
 const p=tmp(t);
 for(const f of ['../x','x/../../y','C:\\x','\\\\host\\folder','CON.txt','a:secret','.. ','/x'])assert.throws(()=>local(p,f));
});
test('organize previews exact moves without writing, move undo and copy preserve data',t=>{
 const p=tmp(t),undo=[],go=(...a)=>fileStep(p,step(...a),undo);
 go('folder','books');go('write','a.txt','hello');
 assert.throws(()=>go('write','a.txt','overwrite'));assert.throws(()=>go('write','a.exe','no'));
 const [s]=go('organize','txt','books');assert.ok(fs.existsSync(local(p,'a.txt')));
 fileStep(p,s,undo);assert.match(go('find','a.txt'),/books/);
 undo.pop()();go('copy','a.txt','b.txt');assert.throws(()=>go('move','a.txt','b.txt'));
 assert.equal(fs.readFileSync(local(p,'b.txt'),'utf8'),'hello');
});
test('review requires fresh ID, stop cancels, session history excludes content',async t=>{
 const p=tmp(t);let stop;
 require.cache[require.resolve('electron')]={loaded:true,exports:{globalShortcut:{register(k,f){stop=f;return true},unregister(){}},dialog:{showOpenDialog:async()=>({filePaths:[p]})}}};
 const {automation}=require('../dist/desktop/automation.cjs');
 const a=automation({show(){},isMinimized:()=>false}),op=(op,args)=>a.request({op,...args});
 t.after(a.reset);
 await op('enable');await op('root');
 const steps=[step('write','private.txt','private data')];
 const first=await op('plan',{steps});assert.ok(first.pending);assert.equal(fs.readdirSync(p).length,0);
 stop();assert.ok((await op('approve',{id:first.pending.id})).error);
 const next=await op('plan',{steps});assert.notEqual(first.pending.id,next.pending.id);
 await op('approve',{id:next.pending.id});await new Promise(r=>setImmediate(r));
 assert.equal(fs.readFileSync(local(p,'private.txt'),'utf8'),'private data');
 assert.doesNotMatch((await op('state')).history.join(),/private/);
 assert.ok((await op('approve',{id:next.pending.id})).error);
 assert.equal((await op('disable')).c.enabled,false);
});
test('keyboard shortcut recognizer covers Tenglish without hijacking compound requests',()=>{
 const {shortcut}=require('../dist/desktop/actions.cjs');
 assert.equal(shortcut('Maya, Gmail open cheyi').action,'website');
 assert.equal(shortcut('Calculator తెరువు').target,'Calculator');
 assert.equal(shortcut('open Gmail and draft an email'),undefined);
 assert.equal(shortcut('set volume to 50%').target,'50');
 assert.equal(validate([shortcut('open vscode')],c)[0].target,'Visual Studio Code');
 assert.throws(()=>validate([step('download','file','bad.exe')],c));
 assert.throws(()=>validate([step('type','Terminal','abc')],c));
});
test('partial workflows halt at the failing step and never resume after stop',async t=>{
 const p=tmp(t);const {automation}=require('../dist/desktop/automation.cjs');
 require('electron').dialog.showOpenDialog=async()=>({filePaths:[p]});
 const a=automation({show(){},isMinimized:()=>false}),op=(op,args)=>a.request({op,...args});
 t.after(a.reset);await op('enable');await op('root');
 const go=async steps=>{const {pending}=await op('plan',{steps});await op('approve',{id:pending.id})};
 await go([step('folder','one'),step('folder','one'),step('folder','two')]);
 await new Promise(r=>setTimeout(r,350));assert.deepEqual(fs.readdirSync(p),['one']);
 await go([step('folder','three'),step('folder','four')]);await op('stop');
 await new Promise(r=>setTimeout(r,300));assert.ok(!fs.existsSync(local(p,'four')));
});
test('Float toggles topmost state and restores window bounds',async t=>{
 const {automation}=require('../dist/desktop/automation.cjs');
 const bounds={x:25,y:40,width:1100,height:720};
 let now=bounds,top=false;
 const a=automation({getNormalBounds:()=>bounds,isMaximized:()=>false,setMinimumSize(){},setBounds:r=>now=r,setAlwaysOnTop:v=>top=v});
 t.after(a.reset);
 assert.ok((await a.request({op:'float'})).float);assert.equal(top,true);assert.equal(now.width,410);
 assert.equal((await a.request({op:'float'})).float,false);assert.deepEqual(now,bounds);assert.equal(top,false);
});
test('direct website names and local workspace fail closed',()=>{
 for(const name of ['file:///test','gmail.com@elsewhere.test','javascript:alert(1)'])assert.throws(()=>address(step('website',name)));
 assert.throws(()=>validate([step('screenshot','bad.jpg')],c));
 assert.throws(()=>validate([step('screenshot','demo.png')],{...c,root:''}));
 assert.throws(()=>validate([step('download','file','a.pdf')],{...c,allowed:['browser']}));
});
test('desktop commands skip review, close resolves last app and Chrome receives one URL',async t=>{
 const {automation}=require('../dist/desktop/automation.cjs'),r=require('../dist/desktop/routine.cjs');
 const dir=tmp(t),cfg=path.join(dir,'desktop.json'),calls=[];
 const win={show(){},isMinimized:()=>false};
 const api=require('electron');
 api.shell={openPath:async path=>{calls.push(path);return ''}};
 t.mock.method(r,'chrome',async url=>{calls.push(url);return 'ok'});
 t.mock.method(require('node:child_process'),'execFile',(exe,args,opts,done)=>({stdin:{on(){},end(data){calls.push(JSON.parse(Buffer.from(data,'base64').toString()));done(null,'ok','')}}}));
 const a=automation(win,cfg);t.after(a.reset);
 await a.request({op:'enable'});
 const run=async text=>{
  const q=await a.request({op:'text',value:text});
  assert.equal(q.error,'');assert.ok(q.handled);assert.equal(q.pending,undefined);
  await new Promise(r=>setImmediate(r));
 };
 await run('open Calculator');await run('close the app');
 assert.match(calls[0],/calc.exe$/i);assert.equal(calls[1].action,'close');assert.equal(calls[1].target,'Calculator');
 await run('open YouTube search for Arduino projects');assert.equal(calls[2],'https://www.youtube.com/results?search_query=Arduino%20projects');
 await run('open Gmail');assert.equal(calls[3],'https://mail.google.com/');
 assert.match(a.offer([step('website','youtube'),step('youtube','arduino')]),/^Requested/);
 await new Promise(r=>setImmediate(r));assert.equal(calls.length,5);
 assert.match(a.offer([step('draft','test@example.com')]),/^Missing email/);
 assert.equal((await a.request({op:'state'})).pending,undefined);
 assert.equal(calls.length,5);
 const message=step('draft','test@example.com','Hello','Draft');
 assert.match(a.offer([message]),/^Allow task observation/);
 await a.request({op:'observe'});
 assert.match(a.offer([message]),/^Requested/);
 assert.match(await a.outcome(),/Task result/);
 assert.equal(calls[5].action,'gmailActive');
 assert.equal(calls[6],'https://mail.google.com/');
 assert.equal(calls[7].action,'draft');
 assert.equal(calls[7].target,'test@example.com');
 assert.equal((await a.request({op:'state'})).pending,undefined);
 a.reset();a.restorePreference();assert.ok(a.enabled());
 await a.request({op:'disable'});a.restorePreference();assert.equal(a.enabled(),false);
});
test('sensitive plans never bypass review and ambiguous close has no fallback',()=>{
 const {direct,desktopPlan}=require('../dist/desktop/routine.cjs');
 for(const a of ['restart','shutdown','lock','draft','recycle','move','write','type','download','screenshot'])assert.equal(direct([step('open','Calculator'),step(a,'x')]),false);
 assert.throws(()=>desktopPlan([step('close','it')],''));
 assert.equal(direct([step('close','Chrome')]),false);
});

test('companion commands restrict playback, mail, pointer and spreadsheet input',()=>{
 for(const x of [step('videoResult','2'),step('speed','1.5'),step('mailReply','','Thank you'),step('annotate','Calculator','Seven'),step('drag','Notepad','First','Second')])assert.equal(validate([x],c).length,1);
 for(const x of [step('videoResult','0'),step('speed','10'),step('mailReply'),step('mailEdit','to','x'),step('drag','Chrome','X','Y'),step('shortcut','Calculator','run'),step('officeText','excel','=1+1')])assert.throws(()=>validate([x],c));
});
test('task observation defaults off, blocks inspection and is revoked on reset',async t=>{
 const a=require('../dist/desktop/automation.cjs').automation({});t.after(a.reset);
 const req=op=>a.request({op});
 assert.equal((await req('enable')).observe,false);
 a.offer([step('inspect','Notepad')]);assert.match(await a.outcome(),/Allow task observation/);
 assert.equal((await req('observe')).observe,true);
 assert.equal((await req('quiet')).quiet,true);
 a.revoke();assert.equal((await req('state')).quiet,false);
 assert.equal((await req('state')).observe,false);
});
test('Chrome host matches manifest and exchanges a framed message over a temporary pipe',{skip:process.platform!=='win32',timeout:9000},async t=>{
 const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'maya-pipe-'));
 const key=require('../chrome/manifest.json').key;
 const id=require('crypto').createHash('sha256').update(Buffer.from(key,'base64')).digest('hex').slice(0,32).split('').map(x=>String.fromCharCode(97+parseInt(x,16))).join('');
 const b=new (require('../dist/desktop/bridge.cjs').ChromeBridge)(dir);
 let proc;t.after(()=>{b.close();proc?.kill();fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})});
 fs.writeFileSync(path.join(dir,'host.json'),'{}');
 fs.copyFileSync('tools/chrome-host.cjs',path.join(dir,'host.cjs'));b.listen();
 const wait=async cond=>{for(let i=0;i<100&&!cond();i++)await new Promise(r=>setTimeout(r,25));assert.ok(cond())};
 await wait(()=>fs.existsSync(path.join(dir,'session.json')));
 proc=require('child_process').spawn(process.execPath,[path.join(dir,'host.cjs'),'chrome-extension://'+id+'/'],{windowsHide:true});
 let bytes=Buffer.alloc(0),ready=false;
 proc.stdout.on('data',chunk=>{
   bytes=Buffer.concat([bytes,chunk]);
   while(bytes.length>=4&&bytes.length>=4+bytes.readUInt32LE()){
    const n=bytes.readUInt32LE(),msg=JSON.parse(bytes.subarray(4,4+n));bytes=bytes.subarray(4+n);
    if(msg.ready){ready=true;continue}
    const data=Buffer.from(JSON.stringify({id:msg.id,text:msg.step.target})),size=Buffer.alloc(4);
    size.writeUInt32LE(data.length);proc.stdin.write(size);proc.stdin.write(data);
   }
 });
 await wait(()=>ready);
 assert.equal(await b.send(step('player','pause'),false,new AbortController().signal),'pause');
});

test('changing a routine task cancels later steps and releases task-only capture',async t=>{
 const calls=[];
 const a=require('../dist/desktop/automation.cjs').automation({});t.after(a.reset);
 const r=require('../dist/desktop/routine.cjs');
 t.mock.method(r,'chrome',async (url,signal)=>{
   calls.push(url);
   if(calls.length===1)await new Promise((_,fail)=>signal.addEventListener('abort',()=>fail(Error('Stopped')),{once:true}));
   return 'Opened';
 });
 await a.request({op:'enable'});await a.request({op:'observe'});
 a.offer([step('google','initial'),step('youtube','cancelled')]);const first=a.outcome();
 assert.ok(a.taskId()>0);
 a.offer([step('google','replacement')]);const second=a.outcome();
 assert.equal(await first,'Task stopped.');assert.match(await second,/Opened/);
 assert.equal(a.taskId(),0);assert.equal(calls.length,2);assert.match(calls[1],/replacement/);
});

test('desktop creation resolves Windows known directory without folder setup or overwrite',async t=>{
 const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'maya-create-'));
 const api=require('electron'),old=api.app;
 api.app={getPath:name=>{assert.equal(name,'desktop');return dir}};
 let floats=0;
 const a=require('../dist/desktop/automation.cjs').automation({},undefined,undefined,()=>floats++);
 t.after(()=>{a.reset();api.app=old;fs.rmSync(dir,{recursive:true,force:true})});
 await a.request({op:'enable'});
 const command=require('../dist/desktop/actions.cjs').shortcut('Create a folder called Arduino Projects on my Desktop');
 assert.match(a.offer([command]),/^Requested/);assert.match(await a.outcome(),/Folder created/);
 assert.equal(floats,1);assert.ok(fs.statSync(path.join(dir,'Arduino Projects')).isDirectory());
 for(const name of ['Desktop/../out','Desktop/C:foo','../a'])assert.throws(()=>validate([step('folder',name)],c));
 a.offer([step('write','Desktop/new.txt','first')]);await a.outcome();
 a.offer([step('write','Desktop/new.txt','second')]);assert.match(await a.outcome(),/failed/);
 assert.equal(fs.readFileSync(path.join(dir,'new.txt'),'utf8'),'first');
});
test('routine actions use concise plans with consent and never authorize sending',()=>{
 const {direct}=require('../dist/desktop/routine.cjs'),{shortcut}=require('../dist/desktop/actions.cjs');
 assert.ok(direct([step('open','Arduino IDE')]));
 assert.ok(direct([shortcut('compose an email')],true));
 assert.equal(shortcut('highlight the Seven button in Calculator').action,'annotate');
 assert.equal(validate([step('mailEdit','body','Hi\\nTeam')],c)[0].value,'Hi\nTeam');
 assert.throws(()=>validate([step('mailEdit','subject','Hi\\nTo:')],c));
 assert.throws(()=>validate([step('send','mail')],c));
 assert.equal(direct([step('recycle','file.txt')],true),false);
});
test('Windows automation helpers parse before dispatch',{skip:process.platform!=='win32'},()=>{
 const ps=require('child_process').spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
 "foreach($name in 'tools/desktop.ps1','tools/browser.ps1','tools/ocr.ps1'){$tokens=$null;$issues=$null;[void][System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path $name),[ref]$tokens,[ref]$issues);if($issues.Count){throw $issues[0]}};Add-Type -Path tools/Controls.cs -ErrorAction Stop"],{windowsHide:true,encoding:'utf8'});
 assert.equal(ps.status,0,ps.stderr);
});

test('floating companion minimizes after load and restores without a second window',async t=>{
 const electron=require('electron'),events=require('events');
 const original={...electron};
 const ipcMain=new events.EventEmitter();
 let child,shown=false,min=false,count=0;
 class Fake extends events.EventEmitter{
  constructor({x,y,width,height}){super();count++;child=this;this.bounds={x,y,width,height};this.webContents=Object.assign(new events.EventEmitter(),{setWindowOpenHandler(){},send(){}})}
  loadFile(){return Promise.resolve()}
  getBounds(){return this.bounds}
  setBounds(b){this.bounds=b;this.emit('resized')}
  showInactive(){shown=true}
  isDestroyed(){return false}
  destroy(){this.emit('closed')}
 }
 Object.assign(electron,{ipcMain,BrowserWindow:Fake,screen:{getAllDisplays:()=>[{workArea:{x:0,y:0,width:1280,height:800}}],getDisplayMatching:()=>({workArea:{x:0,y:0,width:1280,height:800}})}});
 const main={isMinimized:()=>min,getBounds(){},isDestroyed:()=>false,webContents:{},minimize(){assert.ok(shown);min=true},restore(){min=false},show(){},focus(){}};
 const files=require('node:fs'),paths=require('node:path');
 const tmp=files.mkdtempSync(paths.join(require('node:os').tmpdir(),'maya-bounds-'));
 const a=require('../dist/desktop/companion.cjs').companion(main,tmp);
 t.after(()=>{a.dispose();files.rmSync(tmp,{recursive:true,force:true});for(const k of ['screen','ipcMain','BrowserWindow'])electron[k]=original[k]});
 a.ensure();a.ensure();await new Promise(r=>setImmediate(r));assert.ok(child&&min&&a.active());assert.equal(count,1);
 const command=op=>{
  const frame=child.webContents.mainFrame={url:require('node:url').pathToFileURL(paths.resolve('dist/index.html')).href+'#companion'};
  ipcMain.emit('companion-command',{sender:child.webContents,senderFrame:frame},op);
 };
 command('grow');assert.equal(child.bounds.height,470);
 a.toggle();assert.equal(min,false);assert.equal(a.active(),false);
 a.toggle();await new Promise(r=>setImmediate(r));
 assert.equal(child.bounds.height,470);
 command('shrink');assert.equal(child.bounds.height,418);
 command('grow');command('defaultSize');assert.equal(child.bounds.width,290);
 a.toggle();assert.equal(min,false);
});
test('YouTube playback reaches the Windows helper with no extension',async t=>{
 const calls=[];
 t.mock.method(require('node:child_process'),'execFile',(exe,args,opts,done)=>({stdin:{on(){},end(data){calls.push(JSON.parse(Buffer.from(data,'base64').toString()));done(null,'Player state verified.','')}}}));
 const a=require('../dist/desktop/automation.cjs').automation({});t.after(a.reset);
 await a.request({op:'enable'});await a.request({op:'observe'});
 a.offer([step('videoResult','2'),step('player','pause')]);assert.match(await a.outcome(),/verified/);
 assert.deepEqual(calls.map(x=>x.action),['videoResult','player']);
});

test('pause prevents remaining steps until resume and cancellation never replays',async t=>{
 const calls=[];
 const r=require('../dist/desktop/routine.cjs');
 t.mock.method(r,'chrome',async url=>{calls.push(url);return 'opened'});
 const a=require('../dist/desktop/automation.cjs').automation({});
 t.after(a.reset);
 await a.request({op:'enable'});await a.request({op:'observe'});
 const begin=()=>{a.offer([step('google','private-first'),step('youtube','private-second')]);const done=a.outcome();a.pause();return done};
 const first=begin();
 await new Promise(r=>setTimeout(r,230));
 assert.equal(calls.length,1);assert.equal(a.taskId(),0);
 a.speech('Continue.');assert.match(await first,/Task result/);assert.equal(calls.length,2);
 const second=begin();a.speech('Maya, aapu');assert.equal(await second,'Task stopped.');assert.equal(calls.length,3);
 const diagnostics=(await a.request({op:'state'})).recent;
 assert.ok(diagnostics.some(x=>x.includes('paused')));
 assert.doesNotMatch(JSON.stringify(diagnostics),/private|https:/);
 assert.equal((await a.request({op:'clearDiagnostics'})).recent.length,0);
});
test('known browser clicks map to scoped actions and never authorize Send',()=>{
 const {direct,desktopPlan}=require('../dist/desktop/routine.cjs');
 for(const [label,expected] of [['Play','player'],['Compose','compose'],['Send','click']]){
   const plan=desktopPlan([step('click','Chrome',label)],'');
   assert.equal(plan[0].action,expected);assert.equal(direct(plan,true),label!=='Send');
 }
});

test('screen grant works mid-session and expires without enabling automation permanently',async t=>{
 const {automation}=require('../dist/desktop/automation.cjs');
 const cfg=path.join(tmp(t),'auto.json');
 const a=automation({isMinimized:()=>false},cfg);t.after(a.reset);
 assert.equal(a.enabled(),false);assert.ok(a.beginAssist());
 assert.equal((await a.request({op:'state'})).observe,true);
 a.endAssist();assert.equal(a.enabled(),false);assert.equal(fs.existsSync(cfg),false);
 await a.request({op:'enable'});a.beginAssist();a.endAssist();
 assert.equal(a.enabled(),true);assert.equal((await a.request({op:'state'})).observe,false);
});
test('only a session permits direct text in an empty Notepad',()=>{
 const r=require('../dist/desktop/routine.cjs'),a=require('../dist/desktop/actions.cjs');
 const note=a.shortcut('Type Hello into Notepad');
 assert.equal(note.value,'Hello');assert.equal(r.direct([note]),false);assert.equal(r.direct([note],true),true);
 assert.equal(r.direct([{...note,target:'Chrome'}],true),false);
});
