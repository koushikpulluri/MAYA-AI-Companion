import {calendar,researchService,type StudyAction} from './research.cjs';
import {dialog,shell} from 'electron';
import {messageDesk,suggest,type DeskAction} from './messageDesk.cjs';
import {commandFor} from './review.cjs';
import {startup} from './startup.cjs';
import {whatsapp,type WaRequest} from './whatsapp.cjs';
import {companion} from './companion.cjs';
import {alertVoice} from './alertVoice.cjs';
import {planner,type PlanRequest} from './planner.cjs';
import {alerts} from './alert.cjs';
import {automation} from './automation.cjs';
import {screenGate,type DisplayRequest} from './screen.cjs';
import {conversation} from './conversation.cjs';
import {memoryStore} from './memory.cjs';
import {avatarStore} from './avatar.cjs';
import {wakeStore} from './wake.cjs';
import {Tray,Menu,nativeImage,powerMonitor,globalShortcut} from 'electron';
import {talkStore,voiceStore,validPreview} from './voices.cjs';
import {LiveRouter} from './liveRouter.cjs';
import {validMessage} from './live.cjs';
import { app, BrowserWindow, ipcMain, nativeTheme, session, safeStorage, type IpcMainInvokeEvent } from 'electron';
import { profileManager } from './profiles.cjs';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

let active: BrowserWindow | undefined;
export function bringForward() {
  if (!active || active.isDestroyed()) return;
  if (active.isMinimized()) active.restore();
  active.show();
  active.focus();
}

import {isScope,scopes,clearLocal} from './privacy.cjs';
let clearing=false;
export function isClearing(){return clearing}
export async function openWindow() {
  const preference = join(app.getPath('userData'), 'appearance.json');
  function valid(value: unknown): value is 'light' | 'dark' | 'system' {
    return value === 'light' || value === 'dark' || value === 'system';
  }
  let initial: unknown;
  try { initial = JSON.parse(readFileSync(preference,'utf8')).theme; }
  catch { /* First launch or unreadable preference. */ }
  nativeTheme.themeSource = valid(initial) ? initial : 'system';
  const overlay = () => nativeTheme.shouldUseDarkColors
    ? { color: '#100e20', symbolColor: '#f1eef9', height: 44 }
    : { color: '#faf7ff', symbolColor: '#302344', height: 44 };
  const page = join(__dirname, '..', 'index.html');
  const trusted = pathToFileURL(page).href;
  // Persist only local app storage (avatar clips and motion preferences).
  // Keep the HTTP cache disabled. Voice buffers remain in memory.
  const local = session.fromPartition('persist:maya-local',{cache:false});
  let testing=false,camera=false,backgroundScreen=false;
  function revoke(){
    camera=backgroundScreen=false;
    screen.stop();auto.endAssist();
    if(tray&&sessionId)tray.setToolTip('MAYA - voice session');
  }
  local.setPermissionRequestHandler((contents, permission, reply, details) => {
    if(!details){reply(false);return}
    const types='mediaTypes' in details?details.mediaTypes:undefined;
    reply(contents===win.webContents && permission==='media' &&
      details.isMainFrame && details.requestingUrl===trusted &&
      types?.length===1 && ((testing&&types[0]==='audio')||(camera&&types[0]==='video')));
  });
  local.setPermissionCheckHandler((contents, permission, _origin, details) =>
    contents===win.webContents && permission==='media' &&
    details?.isMainFrame===true && details.requestingUrl===trusted && ((testing&&details.mediaType==='audio')||(camera&&details.mediaType==='video')));

  local.on('will-download', event => event.preventDefault());
  const webPreferences = {
    session: local, preload: join(__dirname, 'preload.cjs'),
    sandbox: true, contextIsolation: true, nodeIntegration: false,
    webSecurity: true, webviewTag: false, devTools: false
  };
  let setup: BrowserWindow | undefined;
  const win = new BrowserWindow({
    title: 'MAYA', icon: join(__dirname,'..','avatar1.ico'), width: 1080, height: 720, minWidth: 540, minHeight: 430,
    show: false, backgroundColor: overlay().color, autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: overlay(),
    webPreferences
  });
  active = win;
  const brand=()=>{
    if(win.isDestroyed()||process.platform!=='win32')return;
    const ico=join(__dirname,'..','avatar1.ico');
    try{win.setAppDetails?.({appId:'MAYA.Desktop.Companion',appIconPath:ico,appIconIndex:0,
      relaunchCommand:'"'+process.execPath+'"'+(app.isPackaged?'':' "'+app.getAppPath()+'"'),relaunchDisplayName:'MAYA'})}catch{/* Keep the native window icon on unsupported shells. */}
    if(!win.isDestroyed())win.setIcon?.(ico);
  };
  brand();
  win.on('show',brand);win.on('restore',brand);
  win.webContents.on('did-finish-load',brand);
  const screen=screenGate(win,local,trusted,()=>!!floating?.active());
  win.on('minimize',()=>{
    win.webContents.send('maya:voice','animation',{kind:'pause'});
    const inFloat=!!floating?.active();
    if(!tray&&!inFloat)win.webContents.send('maya:halt');
    if(inFloat)win.webContents.setBackgroundThrottling?.(false);
    if(camera||(!backgroundScreen&&!inFloat)){
      revoke();win.webContents.send('maya:voice','vision',{kind:'stop'});
    }
  });
  win.webContents.on('did-start-loading',revoke);
  win.webContents.on('render-process-gone',revoke);
  function restrict(window:BrowserWindow) {
    window.removeMenu();
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
  }
  restrict(win);
  function authorize(event: IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    if (event.sender !== win.webContents || !frame ||
        frame !== win.webContents.mainFrame || frame.url !== trusted) {
      throw new Error('Untrusted window');
    }
  }
  const floating=typeof ipcMain.on==='function'?companion(win,app.getPath('userData')):undefined;
  const auto=automation(win,join(app.getPath('userData'),'desktop-automation.json'),msg=>{if(sessionId&&liveReady)live.report(msg)},()=>floating?.ensure());
  win.on('restore',()=>{win.webContents.send('maya:voice','animation',{kind:'resume'});floating?.close();if(!tray)win.webContents.setBackgroundThrottling?.(true)});
  win.webContents.on('did-start-loading',auto.reset);
  win.webContents.on('render-process-gone',auto.reset);
  win.webContents.on('did-finish-load',auto.restorePreference);
  ipcMain.handle('maya:auto',(event,a)=>{
    authorize(event);
    if(a?.op==='stop'&&['Always Active','Busy'].includes(desk.snapshot().mode)){desk.stop();deskEvent({op:'stop'})}
    if(floating&&a?.op==='companionState'){floating.update(a.value);return true}
    if(floating&&a?.op==='showPicker'){
      if(floating.active())floating.toggle();
      win.webContents.send('maya:voice','companion',{kind:'picker'});
      return true;
    }
    if(floating&&a?.op==='ensureFloat'){floating.ensure();a={op:'state'}}
    if(floating&&a?.op==='float'){floating.toggle();a={op:'state'}}
    return auto.request(a).then(r=>({...r,float:floating?.active()??r.float}));
  });
  ipcMain.handle('maya:microphone',(event,enabled:unknown)=>{
    authorize(event);
    if(enabled===true && sessionId && !liveReady)return false;
    testing=enabled===true;
    return testing;
  });


  ipcMain.handle('maya:check', event => {
    authorize(event);
    return 'ready';
  });
  const wa=whatsapp(app.getPath('userData'),(status,text)=>{
    if(win.isDestroyed())return;
    if(text)bringForward();
    win.webContents.send('maya:wa-state',status,text);
  });
  function deskEvent(action:unknown){
    if(!win.isDestroyed())win.webContents.send('maya:desk-event',action);
  }
  const desk=messageDesk(app.getPath('userData'),safeStorage,()=>deskEvent({op:'refresh'}));
  function routeWhatsApp(text:string){
    const a=commandFor(text);
    if(!a)return '';
    if(a.op==='stop'){wa.cancel();desk.stop();deskEvent({op:'stop'});return 'WhatsApp assistance stopped.'}
    if(!wa.allowed()){deskEvent({op:'help'});return 'First review the WhatsApp consent screen.'}
    if(a.op==='open'){void wa.request({op:'open'}).catch(()=>deskEvent({op:'help'}));return 'Opening WhatsApp.'}
    if(desk.snapshot().mode==='Off'&&a.op!=='history'){deskEvent({op:'help'});return 'Choose Assistant in WhatsApp first.'}
    if(a.op==='lookup'){
      wa.cancel();bringForward();deskEvent(a);
      return 'Check WhatsApp access in MAYA. Nothing sent.';
    }
    deskEvent(a);
    if(a.op==='summary')return 'I can review selected messages only. Check WhatsApp for unread chats.';
    if(a.op==='busy'||a.op==='always')return 'Review the Business mode in MAYA before activation.';
    if(a.op==='read')return 'Check the WhatsApp review panel.';
    if(a.op==='history')return 'Opening local reply history.';
    return 'Check the WhatsApp panel. Nothing was sent.';
  }
  ipcMain.handle('maya:desk',async(event,a:DeskAction|{op:'command';text:string}|{op:'suggest';text:string;style:string})=>{
    authorize(event);
    if(a?.op==='command'&&typeof a.text==='string'&&a.text.length<=2000)return routeWhatsApp(a.text);
    if(!wa.allowed()&&a?.op!=='stop')throw Error('Consent required');
    if(a.op==='suggest'){
      if(desk.snapshot().mode==='Off'||typeof a.text!=='string'||a.text.length>6000)throw Error('Invalid request');
      const id=(await profiles({op:'list'})).active;
      const key=id&&profiles.activeKey(id);
      if(!key)throw Error('No active profile');
      return suggest(a.text,a.style,key);
    }
    if(a.op==='command')throw Error('Invalid command');
    if(a.op==='stop'||a.op==='mode')wa.cancel();
    return desk.request(a);
  });
  ipcMain.handle('maya:whatsapp',(event,a:WaRequest)=>{
    authorize(event);
    if(a?.op==='disconnect')desk.disconnect();
    if(a.op==='lookup'){
      if(desk.snapshot().mode==='Off'||screen.sharing())throw Error('Lookup disabled');
      return wa.request(a).then(result=>{
      if(screen.sharing()||desk.snapshot().mode==='Off')throw Error('Lookup cancelled');
      if(a.reply||'issue' in result)bringForward();
      if(sessionId&&liveReady&&'issue' in result&&result.issue!=='Lookup cancelled.')live.report('I could not verify an incoming message. Please check WhatsApp in MAYA. Nothing sent.');
      if(sessionId&&liveReady&&'line' in result)live.report(a.reply?'The incoming text is in MAYA for review. Nothing sent.':'I verified the chat opened.');
      return result;
      });
    }
    return wa.request(a);
  });
  let changes=0,confirming=false;
  async function change<T>(fn:()=>Promise<T>){changes++;try{return await fn()}finally{changes--}}
  ipcMain.handle('maya:startup',(event,value?:boolean)=>{authorize(event);return change(()=>startup(value))});
  const sources=researchService();
  ipcMain.handle('maya:study',async(event,a:StudyAction)=>{
    authorize(event);
    if(a?.op==='search')return sources.search(a.query);
    if(a?.op==='recent')return sources.recent();
    if(a?.op==='open'&&sources.canOpen(a.url)){await shell.openExternal(a.url);return 'Opened in your browser.'}
    if(a?.op==='calendar'){
      const item=agenda.request({op:'list'}).items.find(i=>i.id===a.id);
      if(!item)return 'Item no longer available.';
      const data=calendar(item);
      const result=await dialog.showSaveDialog(win,{defaultPath:'MAYA-event.ics',filters:[{name:'Calendar',extensions:['ics']}]});
      if(result.canceled||!result.filePath)return 'Export cancelled.';
      if(!/\.ics$/i.test(result.filePath))return 'Choose an .ics filename.';
      try{writeFileSync(result.filePath,data,{flag:'wx'});return 'Saved calendar file.'}
      catch{return 'Choose a writable folder and a new filename.'}
    }
    return 'Refresh results and try again.';
  });
  const agenda=planner(app.getPath('userData'),safeStorage);
  let talkActive=false;
  const announcements=alertVoice(text=>{
    if(talkActive&&!win.isDestroyed())win.webContents.send('maya:voice','planner',{kind:'alertSpeech',text});
  });
  function announceNext(){
    return announcements.pump(!!sessionId&&liveReady,item=>live.announce(item.kind==='timer',item.text));
  }
  const alert=alerts(win,(op,id,seconds)=>{
    if(op==='open'){bringForward();planEvent('open');return}
    const result=agenda.request({op,id,seconds});
    if(result.error)return {error:result.error};
    announcements.prune(result.items);
    win.webContents.send('maya:voice','planner',{kind:'changed'});
    const updated=result.items.find(i=>i.id===id)!;
    const message=op==='snooze'?'Snoozed until '+new Date(updated.due).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'}):updated.kind==='timer'?'Timer finished. You can start another.':updated.kind==='task'?'Alert dismissed. Task remains open.':updated.repeat==='once'?'Dismissed.':'Dismissed until the next scheduled reminder.';
    return {message,remaining:result.items.filter(i=>i.ring)};
  });
  function planEvent(kind:string){
    if(kind==='changed'){
      const rows=agenda.request({op:'list'}).items;
      announcements.prune(rows);alert.refresh(rows.filter(i=>i.ring));
    }
    if(!win.isDestroyed())win.webContents.send('maya:voice','planner',{kind});
  }
  ipcMain.handle('maya:planner',(event,a:PlanRequest)=>{
    authorize(event);
    const result=agenda.request(a);
    if(result.message)planEvent('changed');
    return result;
  });
  function checkDue(){
    if(win.isDestroyed())return;
    const due=agenda.tick();
    if(!due.length){announceNext();return}
    if(sessionId&&talkActive)announcements.enqueue(due);
    const spoken=announceNext();
    planEvent(spoken?'dueSpoken':'due');
    const currentIds=new Set(due.map(i=>i.id));
    const earlier=agenda.request({op:'list'}).items.filter(i=>i.ring&&!currentIds.has(i.id));
    alert.show([...due,...earlier]);
  }
  const alarm=setInterval(checkDue,1000);
  alarm.unref();
  powerMonitor?.on('resume',checkDue);
  const profiles=profileManager(app.getPath('userData'),safeStorage);
  const preferences=voiceStore(app.getPath('userData'));
  ipcMain.handle('maya:preferences',(event,value)=>{
    authorize(event);
    return preferences(value);
  });
  const memories=conversation(app.getPath('userData'),memoryStore(app.getPath('userData'),safeStorage));
  ipcMain.handle('maya:memories',(event,action)=>{authorize(event);return memories.request(action)});
  const avatar=avatarStore(app.getPath('userData'));
  ipcMain.handle('maya:avatar',(event,value)=>{authorize(event);return avatar(value)});
  const talk=talkStore(app.getPath('userData'));
  ipcMain.handle('maya:talk',(event,value)=>{authorize(event);return talk(value)});
  const wake=wakeStore(app.getPath('userData'),safeStorage);
  ipcMain.handle('maya:wake',(event,value)=>{authorize(event);return wake(value)});
  let tray:Tray|undefined;
  let shortcut=false;
  const hotkey='Control+Alt+Shift+M';
  function removeTray(){
    if(backgroundScreen)revoke();
    tray?.destroy();
    tray=undefined;
    if(shortcut)globalShortcut.unregister(hotkey);
    shortcut=false;
    if(!win.isDestroyed()&&!floating?.active())win.webContents.setBackgroundThrottling?.(true);
  }
  function emergency(){desk.stop();deskEvent({op:'stop'});wa.close();sources.stop();alert.close();auto.revoke();
    revoke();
    memories.clear();
    endLive();
    removeTray();
    if(!win.isDestroyed())win.webContents.send('maya:halt');
  }
  ipcMain.handle('maya:erase',(event,scope:unknown)=>{
    authorize(event);
    if(!isScope(scope)||setup||changes||confirming||clearing)throw Error('Cannot clear data now');
    return erase(scope);
  });
  async function erase(scope:keyof typeof scopes){
    confirming=true;
    try{
      const result=await dialog.showMessageBox(win,{type:'warning',buttons:['Cancel',scope==='all'?'Reset and quit':'Delete and quit'],
        defaultId:0,cancelId:0,title:'MAYA privacy',message:scopes[scope]+'?',
        detail:'This cannot be undone. MAYA will close. External files, browser profiles outside MAYA and online accounts are unchanged.'});
      if(result.response!==1||win.isDestroyed())return false;
      if(changes||setup)throw Error('Finish setup first');
      clearing=true;
      try{
        emergency();win.destroy();
        let startupWarning=false;
        if(scope==='all'&&process.platform==='win32'){
          try{await startup(false)}catch{startupWarning=true}
        }
        await clearLocal(app.getPath('userData'),scope,name=>session.fromPartition(name));
        if(startupWarning)dialog.showErrorBox('Check Windows startup','MAYA data cleared. Could not verify removal of the launch task. Check Task Scheduler.');
      }catch{
        dialog.showErrorBox('Cleanup incomplete','Some data may remain. Reopen MAYA and retry. Check linked devices on your phone.');
      }finally{clearing=false;app.quit()}
      return true;
    }finally{confirming=false}
  }
  powerMonitor?.on('lock-screen',emergency);
  powerMonitor?.on('suspend',emergency);
  win.webContents.on('did-start-loading',removeTray);
  win.webContents.on('render-process-gone',removeTray);
  ipcMain.handle('maya:background',(event,mode)=>{
    authorize(event);
    if(mode==='minimized')return win.isMinimized()&&!floating?.active();
    if(mode==='off'){removeTray();return true}
    if(mode!=='local' && mode!=='cloud')return false;
    try{
      if(!tray){
        const icon=nativeImage.createFromPath(join(__dirname,'..','avatar1.png')).resize({width:24,height:24});
        if(icon.isEmpty())return false;
        tray=new Tray(icon);
        tray.on('click',bringForward);
        shortcut=globalShortcut.register(hotkey,emergency);
        tray.setContextMenu(Menu.buildFromTemplate([
          {label:'Show MAYA',click:bringForward},
          {label:shortcut?'Stop voice (Ctrl+Alt+Shift+M)':'Stop voice',click:emergency},
          {label:'Pause screen sharing',click:()=>{if(backgroundScreen){tray?.setToolTip('MAYA - Screen paused, voice active');win.webContents.send('maya:voice','vision',{kind:'pause'})}}},
          {label:'Stop screen sharing',click:()=>{revoke();win.webContents.send('maya:voice','vision',{kind:'stop'})}}
        ]));
      }
      tray.setToolTip(mode==='local'?'MAYA - Local wake microphone on':'MAYA - voice session');
      win.webContents.setBackgroundThrottling(false);
      return true;
    }catch{removeTray();return false}
  });
  let sessionId='',liveReady=false,duplex=false;
  const live=new LiveRouter(message=>{
    if(!sessionId)return;
    const id=sessionId;
    announcements.event(message.kind);
    if(message.kind==='switching')liveReady=false;
    if(message.kind==='ready')liveReady=true;
    if(message.kind==='audio' && !duplex)liveReady=false;
    if(message.kind==='done'&&live.parked){sessionId='';liveReady=false;testing=false}
    else if(message.kind==='done'||message.kind==='error')endLive();
    if(!win.isDestroyed())win.webContents.send('maya:voice',id,message);
  });
  ipcMain.handle('maya:screen',(event,a:DisplayRequest)=>{
    authorize(event);
    if(a?.op==='stop'){revoke();return true}
    if(setup||win.isMinimized()&&!floating?.active()&&(!backgroundScreen||!['frame','grab','foreground'].includes(a?.op)))return false;
    if(a?.op==='pauseAssist'){auto.endAssist();return true}
    if(a?.op==='assist')return !!sessionId&&screen.canAssist()&&auto.beginAssist();
    if(win.isMinimized()&&a?.op==='camera')return false;
    if(a?.op==='camera'){revoke();screen.camera();camera=true;return true}
    if(a?.op==='background'||a?.op==='foreground'){
      backgroundScreen=screen.background(a.op==='background'&&!!tray&&!!sessionId&&talk().background);
      tray?.setToolTip(backgroundScreen?'MAYA - Screen sharing and microphone active':'MAYA - voice session');
      return backgroundScreen;
    }
    if(a?.op==='list')revoke();
    if((a?.op==='grab'||a?.op==='frame')&&a.task!==undefined&&(!a.task||a.task!==auto.taskId()))return false;
    if(a?.op==='grab')return screen.grab();
    if(a?.op==='list')return screen.list(a.kind);
    if(a?.op==='select'){wa.cancel();return screen.select(a.id)}
    if(a?.op==='frame'&&sessionId&&liveReady&&(a.question===undefined||validMessage(a.question))&&screen.permit(a.jpeg))
      return live.frame(a.jpeg,a.question);
    return false;
  });
  function endLive(){
    announcements.clear();talkActive=false;
    auto.endAssist();live.stop();
    sessionId='';
    liveReady=false;
    testing=false;
  }
  win.webContents.on('did-start-loading',endLive);
  win.webContents.on('render-process-gone',endLive);
  ipcMain.handle('maya:live',(event,op,id,data)=>{
    authorize(event);
    if(typeof id!=='string'|| !/^[a-f0-9-]{36}$/.test(id))return false;
    if(op==='keyboard'||op==='start'||op==='duplex'||op==='continuous'||op==='preview'){
      let initial:string|undefined,image:(()=>string|undefined)|undefined;
      if(op==='keyboard'){
        if(!validMessage(data?.text))return false;
        if(data.jpeg!==undefined){
          if(!screen.permit(data.jpeg))return false;
          image=screen.once(data.jpeg);
        }
        initial=data.text.trim();
        data=data.profile;
      }
      const preview=op==='preview'?data?.preview:undefined;
      if(op==='preview'){
        if(!validPreview(preview))return false;
        data=data.profile;
      }
      if(sessionId || testing || setup || typeof data!=='string')return false;
      let key;
      try{key=profiles.activeKey(data)}catch{return false}
      if(!key)return false;
      sessionId=id;
      duplex=op==='duplex';talkActive=duplex||op==='continuous'||op==='start';
      const stay=!!tray&&talk().background&&(duplex||op==='continuous');
      live.start({whatsapp:preview?undefined:routeWhatsApp,research:preview?undefined:async topic=>{
        const data=await sources.search(topic);
        if(!win.isDestroyed())planEvent('sources');
        return JSON.stringify({notice:data.notice,sources:data.sources.map(({provider,title,detail})=>({provider,title,detail}))});
      },organize:preview?undefined:(data:unknown)=>{
        const answer=agenda.tool(announcements.scope(data));
        if(answer==='Saved successfully.')planEvent('changed');
        return answer;
      },pause:auto.pause,speech:auto.speech,outcome:auto.outcome,cancel:auto.stop,offer:!preview?auto.offer:undefined,key,profile:data,choice:preview?.choice??preferences().saved,language:preview?.language,continuous:duplex || op==='continuous',duplex,onInput:
        !preview?(text,hints)=>{
          const target=announcements.reply(text);
          if(target){
            const result=agenda.request({op:'dismiss',id:target});
            if(result.message)planEvent('changed');
          }
          if(!memories.enabled())return;
          const note=memories.capture(text,hints);
          if(note&&!win.isDestroyed())win.webContents.send('maya:memory-note',note);
        }:undefined,memories:preview?[]:memories.recall(),stay,natural:memories.natural(),initial,image});
      return true;
    }
    if(sessionId!==id)return false;
    if(op==='speechStart'&&duplex){auto.pause();return true}
    if(op==='stop'){endLive();return true}
    if(op==='text')return live.text(data);
    if(op==='resume' && live.resume()){
      liveReady=true;
      return true;
    }
    if(op==='audio' && testing)return !liveReady || live.input(data);
    return false;
  });
  let refreshSetup=false;
  ipcMain.handle('maya:profiles',(event,action)=>{
    if(setup && event.sender===setup.webContents){
      const frame=event.senderFrame;
      if(!frame || frame!==setup.webContents.mainFrame || frame.url!==trusted+'#setup' ||
          !['list','offline','add'].includes(action?.op)) throw new Error('Invalid setup request');
    } else {
      authorize(event);
    }
    if(sessionId && action?.op!=='list')throw new Error('Disconnect Live first.');
    if(live.parked&&action?.op!=='list')live.stop();
    const intro=action?.intro;
    if(intro===undefined)return change(()=>profiles(action));
    if(!setup||event.sender!==setup.webContents||!['offline','add'].includes(action.op)||
       !intro||typeof intro.name!=='string'||!/^[\p{L}\p{M} '’\-]{0,40}$/u.test(intro.name)||
       !['video','video2'].includes(intro.avatar)||typeof intro.natural!=='boolean'||
       !['Default','Leda','Zephyr','Aoede','Callirrhoe','Vindemiatrix','Sulafat'].includes(intro.voice))
      throw Error('Invalid setup choices');
    return change(async()=>{
      const result=await profiles(action);
      if(result.error)return result;
      refreshSetup=true;
      try{
        avatar({kind:intro.avatar});
        preferences({voice:intro.voice,style:'Natural',personality:'Original'});
        if(intro.name.trim()&&memories.request({op:'save',category:'Identity',text:'My name is '+intro.name.trim(),confirmed:true}).error)
          throw Error('Name unavailable');
        if(intro.natural)memories.request({op:'mode',mode:'natural'});
      }catch{return {...result,error:'Profile saved. Some preferences could not be saved. Close setup and check Settings and Memories.'}}
      return result;
    });
  });
  const refresh = () => win.setTitleBarOverlay(overlay());
  nativeTheme.on('updated',refresh);
  ipcMain.handle('maya:theme', (event, choice: unknown) => {
    authorize(event);
    if (choice === undefined) return nativeTheme.themeSource;
    if (!valid(choice)) throw new Error('Invalid theme');
    writeFileSync(preference+'.tmp',JSON.stringify({theme:choice}));
    renameSync(preference+'.tmp',preference);
    nativeTheme.themeSource = choice;
    return choice;
  });
  win.on('closed', () => {
    testing=false;
    endLive();
    removeTray();
    powerMonitor?.off('lock-screen',emergency);
    powerMonitor?.off('suspend',emergency);
    desk.stop();ipcMain.removeHandler('maya:desk');wa.close();ipcMain.removeHandler('maya:whatsapp');ipcMain.removeHandler('maya:startup');
    sources.stop();ipcMain.removeHandler('maya:study');
    clearInterval(alarm);powerMonitor?.off('resume',checkDue);alert.dispose();ipcMain.removeHandler('maya:planner');
    floating?.dispose();auto.reset();ipcMain.removeHandler('maya:auto');
    screen.stop();ipcMain.removeHandler('maya:screen');
    ipcMain.removeHandler('maya:memories');
    ipcMain.removeHandler('maya:avatar');
    ipcMain.removeHandler('maya:talk');
    ipcMain.removeHandler('maya:wake');
    ipcMain.removeHandler('maya:background');
    ipcMain.removeHandler('maya:preferences');
    ipcMain.removeHandler('maya:live');
    ipcMain.removeHandler('maya:erase');ipcMain.removeHandler('maya:microphone');
    ipcMain.removeHandler('maya:check');
    ipcMain.removeHandler('maya:theme');
    ipcMain.removeHandler('maya:profiles');
    nativeTheme.off('updated',refresh);
    active = undefined;
  });
  await win.loadFile(page);
  const first=(await profiles({op:'list'})).first;
  if(win.isDestroyed())return win;
  win.show();
  if(first && !win.isDestroyed()){
    const child=new BrowserWindow({
      parent:win,modal:true,show:false,title:'Set up MAYA',icon:join(__dirname,'..','avatar1.ico'),width:510,height:700,
      minWidth:390,minHeight:390,autoHideMenuBar:true,backgroundColor:overlay().color,
      webPreferences
    });
    setup=child;
    restrict(child);
    child.on('closed',()=>{
      setup=undefined;
      if(!win.isDestroyed()){
        if(refreshSetup)win.webContents.reload();
        win.focus();
      }
    });
    try{
      await child.loadFile(page,{hash:'setup'});
    }catch(error){
      // Shutdown can cancel the setup navigation before its promise settles.
      if(!win.isDestroyed()&&!child.isDestroyed())throw error;
    }
    if(!child.isDestroyed()) child.show();
  }
  return win;
}
