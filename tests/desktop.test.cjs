// Exercise the compiled entry points against stand-ins, without starting Chromium.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {pathToFileURL} = require('node:url');
const fs = require('node:fs');
const {join}=require('node:path');
const profile = fs.mkdtempSync(join(require('node:os').tmpdir(),'maya-theme-'));
require('node:test').after(()=>fs.rmSync(profile,{recursive:true,force:true}));
const nativeTheme = new EventEmitter();
const app = new EventEmitter();
let popup, win, bridge, quit = false;
const handlers = new Map();
const local = Object.assign(new EventEmitter(), {
  setPermissionRequestHandler(fn) { this.request = fn; },
  setPermissionCheckHandler(fn) { this.check = fn; },
  setDisplayMediaRequestHandler(fn) { this.display = fn; }
});
class WindowStub extends EventEmitter {
  constructor(opts) {
    super();
    if(opts.parent) popup=this;
    else win = this;
    this.opts = opts;
    this.webContents = Object.assign(new EventEmitter(), {
      send(channel){if(channel==='maya:halt')haltCount++},
      reload(){this.reloaded=true},
      setBackgroundThrottling(v){this.throttled=v},
      setWindowOpenHandler(fn) { this.popup = fn; }
    });
  }
  setIcon(file){this.icon=file}
  setAppDetails(data){this.details=data}
  setTitleBarOverlay(value) {this.overlay = value;}
  removeMenu() {}
  async loadFile(file,opts) {
    assert.ok(fs.existsSync(file));
    this.webContents.mainFrame = {url:pathToFileURL(file).href+(opts?.hash?"#"+opts.hash:"")};
  }
  isDestroyed() { return false; }
  isMinimized() { return this.minimized; }
  restore() { this.minimized = false; }
  show() { this.shown = true; }
  focus() { this.focused = true; }
}
const sender = () => ({sender:win.webContents, senderFrame:win.webContents.mainFrame});
let indicator,registered,haltCount=0;
const powerMonitor=new EventEmitter();
const api = {
  powerMonitor,
  nativeImage:{createFromPath:()=>({resize:()=>({isEmpty:()=>false})})},
  Menu:{buildFromTemplate:t=>t},
  Tray:class extends EventEmitter{
    constructor(){super();indicator=this}
    setToolTip(t){this.tip=t}
    setContextMenu(m){this.menu=m}
    destroy(){this.closed=true}
  },
  globalShortcut:{register(k,f){registered=f;return true},unregister(){registered=null}},
  nativeTheme, app:Object.assign(app, {getPath:()=>profile,getAppPath:()=>profile,setName(){}, requestSingleInstanceLock:()=>true,
    whenReady:()=>Promise.resolve(),quit(){quit=true;}}),
  BrowserWindow:WindowStub, session:{fromPartition:(name,options)=>{assert.equal(name,'persist:maya-local');assert.equal(options.cache,false);return local}},
  ipcMain:{handle:(k,f)=>handlers.set(k,f),removeHandler:k=>handlers.delete(k)},
  contextBridge:{exposeInMainWorld:(key,obj)=>{assert.equal(key,'maya');bridge=obj;}},
  ipcRenderer:{invoke:async (key,...args)=>handlers.get(key)(sender(),...args)}
};
require.cache[require.resolve('electron')] = {loaded:true,exports:api};
require('../dist/desktop/main.cjs');
require('../dist/desktop/preload.cjs');

test('stub window loads built local page and isolated preload', () => {
  assert.ok(win.shown);
  const prefs = win.opts.webPreferences;
  assert.ok(fs.existsSync(prefs.preload));
  assert.ok(prefs.sandbox && prefs.contextIsolation && prefs.webSecurity);
  assert.equal(prefs.nodeIntegration,false);
});
test('stub bridge accepts only the expected top frame', async () => {
  assert.deepEqual(Object.keys(bridge),require('./expected-bridge.cjs'));
  assert.throws(()=>handlers.get('maya:profiles')({...sender(),sender:{}},{op:'list'}),/Untrusted/);
  assert.equal((await bridge.profiles({op:'list'})).first,true);
  assert.throws(()=>handlers.get('maya:live')({...sender(),sender:{}},'start',''),/Untrusted/);
  assert.equal(await bridge.live('start','00000000-0000-0000-0000-000000000000','no-profile'),false);
  assert.equal(await bridge.check(),'ready');
  const check=handlers.get('maya:check');
  assert.throws(()=>check({...sender(),sender:{}}),/Untrusted/);
  assert.throws(()=>check({...sender(),senderFrame:{...sender().senderFrame}}),/Untrusted/);
  const frame=sender().senderFrame;
  const original=frame.url;
  frame.url='https://example.invalid/';
  assert.throws(()=>check(sender()),/Untrusted/);
  frame.url=original;
});
test('setup navigation cancellation during shutdown is harmless but real load failures propagate',async()=>{
 const {openWindow}=require('../dist/desktop/window.cjs');
 assert.deepEqual((await bridge.study({op:'recent'})).sources,[]);
 const original=WindowStub.prototype.loadFile;
 popup.emit('closed');win.emit('closed');
 try{
  for(const closing of [true,false]){
   WindowStub.prototype.loadFile=async function(file,opts){
    if(!opts?.hash)return original.call(this,file,opts);
    if(closing){
     this.isDestroyed=()=>true;this.emit('closed');
     win.isDestroyed=()=>true;win.emit('closed');
    }
    throw new Error('setup navigation failed');
   };
   if(closing)await assert.doesNotReject(openWindow());
   else{
    await assert.rejects(openWindow(),/setup navigation failed/);
    popup.emit('closed');win.emit('closed');
   }
  }
 }finally{
  WindowStub.prototype.loadFile=original;
  await openWindow();
 }
});
test('first launch creates a restricted popup, then offline choice suppresses it',async()=>{
  assert.ok(popup.shown && popup.opts.modal && popup.opts.parent===win);
  assert.equal(popup.opts.webPreferences.sandbox,true);
  const event={sender:popup.webContents,senderFrame:popup.webContents.mainFrame};
  const handle=handlers.get('maya:profiles');
  assert.throws(()=>handle(event,{op:'delete'}),/Invalid setup/);
  assert.throws(()=>handle({...event,senderFrame:{}},{op:'list'}),/Invalid setup/);
  const intro={avatar:'video',voice:'Zephyr',name:'',natural:false};
  assert.throws(()=>handle(sender(),{op:'offline',intro}),/Invalid setup/);
  assert.throws(()=>handle(event,{op:'offline',intro:{...intro,voice:'missing'}}),/Invalid setup/);
  assert.equal((await handle(event,{op:'add',intro,name:'Test',key:'invalid'})).error!==undefined,true);
  assert.equal((await bridge.avatar()).kind,'video2');
  assert.equal((await handle(event,{op:'offline',intro})).first,false);
  assert.equal((await bridge.avatar()).kind,'video');
  assert.equal((await bridge.preferences()).saved.voice,'Zephyr');
  popup.emit('closed');
  assert.ok(win.webContents.reloaded);
  assert.ok(win.focused);
  assert.throws(()=>handle(event,{op:'list'}),/Untrusted/);
  win.emit('closed');
  popup=undefined;
  await require('../dist/desktop/window.cjs').openWindow();
  assert.equal(popup,undefined);
  assert.ok(win.shown);
  assert.equal((await bridge.avatar()).kind,'video');
  await bridge.avatar({kind:'video'});
  await bridge.preferences({voice:'Default',style:'Natural',personality:'Original'});
});
test('startup and WhatsApp controls require the trusted top frame',()=>{
 for(const key of ['maya:startup','maya:whatsapp','maya:erase'])
 assert.throws(()=>handlers.get(key)({...sender(),senderFrame:{}},true),/Untrusted/);
});
test('reset rejects arbitrary paths and cancellation is the native default',async()=>{
 const prev=api.dialog;
 api.dialog={showMessageBox:async(w,options)=>{
  assert.equal(options.cancelId,0);assert.equal(options.defaultId,0);
  assert.equal(options.buttons[0],'Cancel');return {response:0};
 }};
 try{
  await assert.rejects(bridge.erase('../data'),/Cannot clear/);
  assert.equal(await bridge.erase('all'),false);
  assert.ok(!quit);
 }finally{api.dialog=prev}
});
test('Windows startup uses the correct launch arguments and keeps existing windows in place',()=>{
 const {launchArgs,taskScript}=require('../dist/desktop/startup.cjs');
 assert.equal(launchArgs(false,'C:\\my projects\\MAYA'),'"C:\\my projects\\MAYA" --maya-autostart');
 assert.equal(launchArgs(true,'ignored'),'--maya-autostart');
 assert.match(taskScript,/Triggers.Create\(9\)/);assert.match(taskScript,/StateChange=8/);
 assert.match(taskScript,/DeleteTask/);assert.match(taskScript,/RunLevel=0/);
 win.focused=false;app.emit('second-instance',{},['MAYA.exe','--maya-autostart']);
 assert.equal(win.focused,false);
});
test('WhatsApp window requires all checks, uses no preload, prevents redirects and clears its own session',async t=>{
 const dir=fs.mkdtempSync(join(profile,'wa-'));
 const {whatsapp,allowedPage}=require('../dist/desktop/whatsapp.cjs');
 assert.equal(allowedPage('https://web.whatsapp.com.fake.test/'),false);
 assert.equal(allowedPage('https://web.whatsapp.com/'),true);
 const old=api.BrowserWindow,session=api.session,prior=win,oldShell=api.shell;
 let blockedPage=false,external='',agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) MAYA/7.7.1 Chrome/146.0.0.0 Electron/41.2.0 Safari/537.36';
 api.shell={openExternal:async url=>{external=url}};
 t.after(()=>{api.shell=oldShell});
 t.after(()=>{api.BrowserWindow=old;api.session=session;win=prior});
 let cleared=0,created=0;
 const isolated=Object.assign(new EventEmitter(),{getUserAgent:()=>agent,setUserAgent:v=>{agent=v},setPermissionCheckHandler(){},setPermissionRequestHandler(){},setDisplayMediaRequestHandler(){},async clearCache(){},async clearData(){cleared++}});
 api.session={fromPartition:key=>{assert.equal(key,'persist:maya-whatsapp');return isolated}};
 api.BrowserWindow=class extends WindowStub{
  constructor(opts){super(opts);created++}
  setContentProtection(){}
  destroy(){this.emit('closed')}
  async loadURL(url){assert.equal(url,'https://web.whatsapp.com/');this.webContents.getURL=()=>url;this.webContents.executeJavaScriptInIsolatedWorld=async()=>blockedPage;this.webContents.emit('did-finish-load')}
 };
 const client=whatsapp(dir,()=>{});
 await assert.rejects(client.request({op:'open'}),/Consent/);
 await assert.rejects(client.request({op:'consent',checks:[true,true,true,true,false]}),/Consent/);
 assert.equal(created,0);
 await assert.rejects(client.request({op:'browser'}),/Consent/);
 await client.request({op:'consent',checks:Array(5).fill(true)});
 assert.match(agent,/like Gecko\) Chrome\/146\.0\.0\.0 Safari\/537\.36$/);
 assert.equal((await client.request({op:'status'})).state,'open');
 assert.equal(win.opts.webPreferences.preload,undefined);
 assert.ok(win.opts.webPreferences.sandbox&&!win.opts.webPreferences.nodeIntegration);
 let blocked=false;win.webContents.emit('will-redirect',{preventDefault(){blocked=true}},'https://other.test/');assert.ok(blocked);
 await client.request({op:'open'});assert.equal(created,1);
 await client.request({op:'confirm'});
 assert.ok((await whatsapp(dir,()=>{}).request({op:'status'})).linked);
 await client.request({op:'close'});
 blockedPage=true;await client.request({op:'open'});
 assert.equal((await client.request({op:'status'})).state,'unsupported');
 assert.equal(cleared,0);
 await assert.rejects(client.request({op:'confirm'}),/Invalid/);
 await client.request({op:'browser',url:'https://example.org'});
 assert.equal(external,'https://web.whatsapp.com/');
 blockedPage=false;await client.request({op:'open'});
 assert.equal((await client.request({op:'status'})).state,'open');
 await client.request({op:'disconnect'});assert.equal(cleared,1);
 assert.equal((await whatsapp(dir,()=>{}).request({op:'status'})).allowed,false);
});
test('stub permission, navigation and popup handlers deny requests', () => {
  assert.equal(local.check(),false);
  let decision, display, blocked=false;
  local.request(null,'media',r=>decision=r);
  local.display({},r=>display=r);
  assert.equal(decision,false);
  assert.deepEqual(display,{});
  assert.equal(win.webContents.popup().action,'deny');
  win.webContents.emit('will-navigate',{preventDefault(){blocked=true;}});
  assert.ok(blocked);
});
test('microphone permission is scoped to trusted audio requests during a test',async()=>{
  const wc=win.webContents;
  const details={requestingUrl:wc.mainFrame.url,isMainFrame:true,mediaType:'audio',mediaTypes:['audio']};
  function request(d=details){
    let result;
    local.request(wc,'media',v=>result=v,d);
    return result;
  }
  assert.equal(request(),false);
  assert.throws(()=>handlers.get('maya:microphone')({...sender(),sender:{}},true),/Untrusted/);
  assert.equal(await bridge.microphone(true),true);
  assert.equal(request(),true);
  assert.equal(local.check(wc,'media','file://',details),true);
  assert.equal(local.check(wc,'media','file://',{...details,mediaType:'video'}),false);
  for(const change of [{mediaTypes:['video']},{mediaTypes:['video','audio']},{isMainFrame:false},{requestingUrl:'file:///other'}])
    assert.equal(request({...details,...change}),false);
  await bridge.microphone(false);
  assert.equal(request(),false);
});
test('theme defaults to system, saves allowed values and rejects other inputs',async()=>{
  assert.equal(await bridge.theme(),'system');
  for(const choice of ['dark','light','system']){
    assert.equal(await bridge.theme(choice),choice);
    assert.equal(nativeTheme.themeSource,choice);
    assert.deepEqual(JSON.parse(fs.readFileSync(join(profile,'appearance.json'))),{theme:choice});
  }
  await assert.rejects(bridge.theme('unknown'),/Invalid/);
  assert.throws(()=>handlers.get('maya:theme')({...sender(),sender:{}},'light'),/Untrusted/);
  assert.equal(await bridge.theme(),'system');
});
test('simulated Windows appearance updates change title bar colors',()=>{
  nativeTheme.shouldUseDarkColors=false;
  nativeTheme.emit('updated');
  const light = win.overlay.color;
  nativeTheme.shouldUseDarkColors=true;
  nativeTheme.emit('updated');
  assert.notEqual(win.overlay.color,light);
});
test('voice preferences validate choices, persist across opens and restore defaults',async()=>{
  const {voiceStore,validPreview}=require('../dist/desktop/voices.cjs');
  const initial=await bridge.preferences();
  const choice={voice:'Zephyr',style:'Cheerful',personality:'Supportive'};
  await bridge.preferences(choice);
  assert.deepEqual(voiceStore(profile)().saved,choice);
  await assert.rejects(bridge.preferences({...choice,voice:'__proto__'}));
  await assert.rejects(bridge.preferences({...choice,style:'custom instruction'}));
  assert.equal(validPreview({choice,language:'arbitrary prompt'}),false);
  assert.deepEqual((await bridge.preferences()).saved,choice);
  assert.throws(()=>handlers.get('maya:preferences')({...sender(),sender:{}},choice),/Untrusted/);
  assert.deepEqual((await bridge.preferences(initial.original)).saved,initial.original);
});
test('broken voice settings fall back to original without exposing contents',async()=>{
  fs.writeFileSync(join(profile,'voice.json'),'invalid data');
  const o=await bridge.preferences();
  assert.deepEqual(o.saved,o.original);
  assert.match(o.warning,/original/);
  assert.doesNotMatch(o.warning,/invalid data/);
});
test('wake and background IPC are limited to the trusted main frame',async()=>{
  for(const name of ['wake','background'])assert.throws(()=>handlers.get('maya:'+name)({...sender(),sender:{}},'local'),/Untrusted/);
  assert.equal(await bridge.background('unknown'),false);
  win.minimized=false;assert.equal(await bridge.background('minimized'),false);
  win.minimized=true;assert.equal(await bridge.background('minimized'),true);win.minimized=false;
  assert.equal(await bridge.wake(),null);
});
test('tray stops, lock and suspend cancel voice and release background resources',async()=>{
  for(const action of ['tray','lock-screen','suspend','shortcut']){
    assert.equal(await bridge.background('local'),true);
    assert.match(indicator.tip,/Local/);
    assert.equal(win.webContents.throttled,false);
    assert.equal(await bridge.background('cloud'),true);
    assert.match(indicator.tip,/voice session/);
    if(action==='tray')indicator.menu[1].click();
    else if(action==='shortcut')registered();
    else powerMonitor.emit(action);
    assert.ok(indicator.closed);
    assert.equal(win.webContents.throttled,true);
    assert.equal(registered,null);
  }
  assert.equal(haltCount,4);
});
test('Talk uses local wake and continuous by default, persists only valid options',async()=>{
  const initial={wake:true,continuous:true,interrupt:true,background:false};
  assert.deepEqual(await bridge.talk(),initial);
  assert.throws(()=>handlers.get('maya:talk')({...sender(),sender:{}},initial),/Untrusted/);
  await assert.rejects(bridge.talk({...initial,background:'yes'}));
  await assert.rejects(bridge.talk({...initial,continuous:false,interrupt:true}));
  const custom={...initial,interrupt:true,background:true};
  await bridge.talk(custom);
  assert.deepEqual(require('../dist/desktop/voices.cjs').talkStore(profile)(),custom);
  fs.writeFileSync(join(profile,'talk.json'),'{}');
  assert.deepEqual(await bridge.talk(),initial);
});
test('avatar defaults, restricted IPC and local selection across loads',async()=>{
  await assert.rejects(handlers.get('maya:study')({...sender(),sender:{}},{op:'recent'}),/Untrusted/);
  assert.match(await handlers.get('maya:study')(sender(),{op:'open',url:'file:///C:/'}),/Refresh/);
  assert.throws(()=>handlers.get('maya:planner')({...sender(),sender:{}},{op:'list'}),/Untrusted/);
  assert.throws(()=>handlers.get('maya:memories')({...sender(),sender:{}},{op:'list'}),/Untrusted/);
  assert.throws(()=>handlers.get('maya:avatar')({...sender(),sender:{}},{kind:'mini'}),/Untrusted/);
  assert.equal((await bridge.avatar()).kind,'video');
  const {avatarStore}=require('../dist/desktop/avatar.cjs');
  assert.equal(avatarStore(require('node:path').join(profile,'fresh'))().kind,'video2');
  for(const kind of ['video2','video']){
    await bridge.avatar({kind});
    assert.deepEqual(avatarStore(profile)(),{kind});
  }
});
test('only bundled avatar choices can replace a saved selection',async()=>{
 await bridge.avatar({kind:'video2'});
 for(const kind of ['mini','maya','portrait','vrm','glb','../avatar'])await assert.rejects(bridge.avatar({kind}));
 assert.equal((await bridge.avatar()).kind,'video2');
 await bridge.avatar({kind:'video'});
});
test('screen authorization binds one source to a trusted video-only gesture',async()=>{
  assert.throws(()=>handlers.get('maya:auto')({...sender(),sender:{}},{op:'enable'}),/Untrusted/);
  assert.throws(()=>handlers.get('maya:screen')({...sender(),sender:{}},{op:'list',kind:'screen'}),/Untrusted/);
  win.getMediaSourceId=()=> 'window:7:0';
  api.desktopCapturer={getSources:async opts=>{
    assert.ok(opts.thumbnailSize.width>0);
    return [{id:'window:7:0',name:'MAYA'},{id:'window:9:0',name:'Example',thumbnail:{isEmpty:()=>false,toJPEG:()=>Buffer.from([1,2])}}];
  }};
  const request={frame:win.webContents.mainFrame,userGesture:true,videoRequested:true,audioRequested:false};
  const grant=async extra=>{
    const sources=await bridge.screen({op:'list',kind:'window'});
    assert.equal(sources.length,1);assert.equal(sources[0].name,'Example');
    assert.equal(await bridge.screen({op:'select',id:'window:9:0'}),false);
    assert.equal(await bridge.screen({op:'select',id:sources[0].id}),true);
    let result;local.display({...request,...extra},r=>result=r);
    return result;
  };
  for(const bad of [{audioRequested:true},{userGesture:false},{frame:{...request.frame}}])
    assert.deepEqual(await grant(bad),{});
  assert.deepEqual(await grant({}),{});assert.deepEqual(await bridge.screen({op:'grab'}),Buffer.from([1,2]));
  local.display(request,r=>assert.deepEqual(r,{}));
  await bridge.screen({op:'stop'});assert.equal(await bridge.screen({op:'grab'}),false);
});
test('single-frame grants expire on Stop and reject malformed or oversized frames',async()=>{
  const {validFrame,screenGate}=require('../dist/desktop/screen.cjs');
  const frame=Buffer.from([255,216,255,0,1,2,3,4,5,6,255,217]).toString('base64');
  assert.equal(validFrame(frame),true);
  for(const item of [null,{},'image',frame.repeat(60000),'////'.repeat(20)])assert.equal(validFrame(item),false);
  const gate=screenGate(win,{setDisplayMediaRequestHandler(){}},win.webContents.mainFrame.url);
  assert.equal(gate.permit(frame),false);
  const take=gate.once(frame);gate.stop();assert.equal(take(),undefined);
});
test('camera requires explicit trusted video only permission and revokes on minimize',async()=>{
  const wc=win.webContents;
  function check(types=['video']){
    let allowed;
    local.request(wc,'media',v=>allowed=v,{isMainFrame:true,requestingUrl:wc.mainFrame.url,mediaTypes:types});
    return allowed;
  }
  assert.equal(check(),false);
  await bridge.screen({op:'camera'});assert.equal(check(),true);
  assert.equal(check(['audio','video']),false);
  assert.equal(await bridge.screen({op:'background'}),false);
  win.emit('minimize');assert.equal(check(),false);
  await bridge.screen({op:'camera'});await bridge.screen({op:'stop'});assert.equal(check(),false);
});
test('background permission binds to selected screen and clears on stop',async()=>{
 const {screenGate}=require('../dist/desktop/screen.cjs');
 const g=screenGate(win,{setDisplayMediaRequestHandler(){}},win.webContents.mainFrame.url);
 const [item]=await g.list('window');g.select(item.id);
 assert.equal(g.background(true),false);await g.grab();assert.equal(g.background(true),true);
 win.minimized=true;
 assert.ok(await g.grab());g.stop();assert.equal(await g.grab(),false);win.minimized=false;
});
test('Float permits the chosen display only and stop invalidates it',async t=>{
 const {screenGate}=require('../dist/desktop/screen.cjs');
 const capturer=require('electron').desktopCapturer;
 t.mock.method(capturer,'getSources',async()=>[{id:'screen:8:0',display_id:'8',name:'Monitor',thumbnail:{isEmpty:()=>false,toJPEG:()=>Buffer.from([1,2])}}]);
 let floating=false;
 const gate=screenGate(win,{setDisplayMediaRequestHandler(){}},win.webContents.mainFrame.url,()=>floating);
 const [item]=await gate.list('screen');
 assert.equal(item.display,'8');assert.ok(gate.select(item.id));assert.equal(gate.canAssist(),false);
 try{
   win.minimized=true;assert.equal(await gate.grab(),false);
   floating=true;assert.ok(await gate.grab());assert.ok(gate.canAssist());
   floating=false;assert.equal(await gate.grab(),false);
   gate.stop();floating=true;assert.equal(await gate.grab(),false);assert.equal(gate.canAssist(),false);
 }finally{win.minimized=false}
});
test('MAYA reapplies Avatar 1 and a stable Windows identity after restore',{skip:process.platform!=='win32'},()=>{
 for(const event of ['show','restore']){
   win.icon='';win.emit(event);assert.match(win.icon,/avatar1\.ico$/);
   assert.ok(fs.existsSync(win.icon));assert.equal(win.details.appId,'MAYA.Desktop.Companion');
   assert.equal(win.details.appIconPath,win.icon);
 }
});
test('stub second launch restores existing window and last close exits', () => {
  win.minimized=true;
  app.emit('second-instance');
  assert.ok(!win.minimized && win.focused);
  win.emit('closed');
  assert.equal(handlers.size,0);
  app.emit('window-all-closed');
  assert.ok(quit);
});
test('alert is independent from minimized main, ignores foreign IPC and snoozes only its own item',async t=>{
 const bus=new EventEmitter();let alertWindow;
 const old=api.BrowserWindow,oldIpc=api.ipcMain;
 api.ipcMain=bus;api.screen={getDisplayMatching:()=>({workArea:{x:0,y:0,width:920,height:620}})};
 api.BrowserWindow=class extends EventEmitter{
  constructor(opts){super();this.opts=opts;alertWindow=this;this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){},send:(channel,data)=>this.payload=data});}
  setContentProtection(on){this.protected=on}
  isDestroyed(){return !!this.dead}
  showInactive(){this.visible=true}
  destroy(){this.dead=true;this.emit('closed')}
  async loadFile(path){assert.ok(fs.existsSync(path));this.webContents.mainFrame={url:pathToFileURL(path).href}}
 };
 t.after(()=>{api.BrowserWindow=old;api.ipcMain=oldIpc;delete api.screen});
 const {alerts}=require('../dist/desktop/alert.cjs'),calls=[];
 const popup=alerts({getBounds:()=>({}),isMinimized:()=>true},(...a)=>{calls.push(a);return calls.length===1?{error:'Save failed'}:{message:'Snoozed until 9:22'}});
 t.after(popup.dispose);
 popup.show([{kind:'timer',text:'Study',id:'one'}]);await new Promise(r=>setImmediate(r));
 assert.equal(alertWindow.opts.alwaysOnTop,true);assert.equal(alertWindow.visible,true);
 assert.equal(alertWindow.protected,true);assert.equal(alertWindow.payload.text,'Study');
 const sender=alertWindow.webContents;
 bus.emit('maya:alert-choice',{sender:win.webContents,senderFrame:sender.mainFrame},'dismiss');
 assert.deepEqual(calls,[]);
 for(const delay of [0,-5,1.5,86401,'30'])bus.emit('maya:alert-choice',{sender,senderFrame:sender.mainFrame},'snooze',delay);
 assert.deepEqual(calls,[]);
 bus.emit('maya:alert-choice',{sender,senderFrame:sender.mainFrame},'snooze',30);
 assert.equal(alertWindow.payload.error,'Save failed');
 bus.emit('maya:alert-choice',{sender,senderFrame:sender.mainFrame},'snooze',30);
 assert.equal(alertWindow.payload.message,'Snoozed until 9:22');
 bus.emit('maya:alert-choice',{sender,senderFrame:sender.mainFrame},'dismiss');
 assert.deepEqual(calls,[['snooze','one',30],['snooze','one',30]]);
});
test('alert picker sends seconds and minutes and Back does not snooze',()=>{
 const controls={},sent=[],ipcRenderer=new EventEmitter();
 ipcRenderer.send=(...args)=>sent.push(args);
 const elem=id=>controls[id]??={focus(){},select(){}};
 const button={dataset:{op:'snooze'}};
 const document={getElementById:elem,querySelectorAll:()=>[button]};
 const code=fs.readFileSync(join(__dirname,'../dist/desktop/alertPreload.cjs'),'utf8');
 require('node:vm').runInNewContext(code,{exports:{},document,require:()=>({ipcRenderer})});
 ipcRenderer.emit('maya:alert-data',null,{kind:'reminder',text:'drink water',count:1});
 button.onclick();assert.equal(controls.choices.hidden,false);
 controls.back.onclick();assert.equal(controls.choices.hidden,true);
 assert.ok(!sent.some(a=>a[1]==='snooze'));
 for(const [unit,amount,total] of [['1',15,15],['60',2,120]]){
  button.onclick();controls.unit.value=unit;controls.unit.onchange();
  controls.amount.valueAsNumber=amount;controls.choices.onsubmit({preventDefault(){}});
  assert.deepEqual(sent.at(-1),['maya:alert-choice','snooze',total]);
 }
});

test('floating size stays on the chosen monitor and returns to default',()=>{
 const {fitCompanion:fit}=require('../dist/desktop/companion.cjs');
 const work={x:-1280,y:40,width:1280,height:680};
 const b={x:-310,y:282,width:290,height:418};
 let r=fit(b,work,'grow');assert.equal(r.height,470);assert.equal(r.width,326);
 assert.deepEqual(fit(r,work,'shrink'),b);
 for(let i=0;i<20;i++)r=fit(r,work,'grow');
 assert.equal(r.height,680);assert.equal(r.width,650);assert.equal(r.y,40);
 assert.ok(r.x+r.width<=0);
 r=fit(r,work,'defaultSize');assert.equal(r.height,418);assert.equal(r.width,290);
 for(let i=0;i<30;i++)r=fit(r,work,'shrink');
 assert.equal(r.height,260);assert.equal(r.width,220);
});
test('reset scopes keep unrelated files and clear only the three app sessions',async t=>{
 const {clearLocal,eraseRecords}=require('../dist/desktop/privacy.cjs');
 const folder=fs.mkdtempSync(join(require('node:os').tmpdir(),'maya-test-clear-'));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const files=['memories.bin','memories.bin.tmp','planner.bin','gemini-profiles.bin','wa-replies.bin','companion.json','wake.bin','work.txt','planner.bin.archive'];
 for(const name of files)fs.writeFileSync(join(folder,name),'fixture');
 assert.throws(()=>eraseRecords(folder,'..'));
 const calls=[];
 const get=name=>({async clearData(){calls.push(name)},async clearStorageData(){},async clearCache(){}});
 await clearLocal(folder,'memories',get);
 assert.ok(!fs.existsSync(join(folder,'memories.bin.tmp')));
 assert.ok(fs.existsSync(join(folder,'planner.bin')));
 await clearLocal(folder,'planner',get);assert.equal(calls.length,0);
 assert.ok(fs.existsSync(join(folder,'gemini-profiles.bin')));
 await clearLocal(folder,'all',get);
 assert.deepEqual(calls,['persist:maya-local','persist:maya-browser','persist:maya-whatsapp']);
 assert.deepEqual(fs.readdirSync(folder).sort(),['planner.bin.archive','work.txt']);
});
test('privacy audit rejects synthetic secret and misplaced data without echoing it',t=>{
 const folder=fs.mkdtempSync(join(require('node:os').tmpdir(),'maya-test-audit-'));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const {inspect}=require('../tools/privacy-audit.cjs');
 const fake='AIza'+'x'.repeat(35);
 fs.writeFileSync(join(folder,'index.html'),fake);fs.writeFileSync(join(folder,'memories.bin'),'test');
 const findings=inspect(folder);assert.equal(findings.length,2);assert.ok(!findings.join().includes(fake));
});
