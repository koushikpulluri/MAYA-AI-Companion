import {BrowserWindow,ipcMain,screen} from 'electron';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {Item} from './planner.cjs';

type Receipt={error?:string;message?:string;remaining?:Item[]};
export function alerts(main:BrowserWindow,action:(op:'open'|'dismiss'|'snooze',id:string,seconds?:number)=>Receipt|void){
 const page=join(__dirname,'../alert.html');
 let popup:BrowserWindow|undefined,id='',timer:ReturnType<typeof setTimeout>|undefined;
 function close(){
  clearTimeout(timer);id='';
  const old=popup;popup=undefined;
  if(old&&!old.isDestroyed())old.destroy();
 }
 function show(items:Item[]){
  const first=items[0];if(!first){close();return}
  close();
  const area=screen.getDisplayMatching(main.getBounds()).workArea;
  const w=popup=new BrowserWindow({
   width:360,height:166,x:Math.round(area.x+(area.width-360)/2),y:area.y+24,
   title:'MAYA alert',show:false,skipTaskbar:true,transparent:true,frame:false,resizable:false,alwaysOnTop:true,
   webPreferences:{preload:join(__dirname,'alertPreload.cjs'),sandbox:true,contextIsolation:true,devTools:false,nodeIntegration:false}
  });
  id=first.id;
  w.setContentProtection(true);
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  w.webContents.on('will-navigate',e=>e.preventDefault());
  w.on('closed',()=>{if(w===popup){popup=undefined;id='';clearTimeout(timer)}});
  void w.loadFile(page).then(()=>{
   if(w!==popup||w.isDestroyed())return;
   w.webContents.send('maya:alert-data',{kind:first.kind,text:first.text.slice(0,160),count:items.length});
   w.showInactive();timer=setTimeout(close,30000);
  }).catch(()=>{if(w===popup)close()});
 }
 ipcMain.on?.('maya:alert-choice',(e,op,seconds)=>{
  if(!popup||popup.isDestroyed()||e.sender!==popup.webContents||e.senderFrame!==popup.webContents.mainFrame||e.senderFrame?.url!==pathToFileURL(page).href)return;
  if(op==='editing'||op==='back'){
    clearTimeout(timer);
    if(op==='back')timer=setTimeout(close,30000);
    return;
  }
  if(op==='hide'){close();return}
  if(op!=='open'&&op!=='snooze'&&op!=='dismiss')return;
  if(!id)return;
  const target=id;
  if(op==='snooze'&&(!Number.isInteger(seconds)||seconds<1||seconds>86400)){
    popup.webContents.send('maya:alert-result',{error:'Choose between 1 second and 24 hours.'});return;
  }
  const result=op==='snooze'?action(op,target,seconds):action(op,target);
  if(!result||op==='open'){close();return}
  clearTimeout(timer);
  if(result.error){
    popup.webContents.send('maya:alert-result',{error:result.error});
    return;
  }
  id='';
  popup.webContents.send('maya:alert-result',{message:result.message});
  timer=setTimeout(()=>show(result.remaining||[]),1500);
 });
 return {show,refresh(items:Item[]){if(popup&&!items.some(i=>i.id===id))show(items)},close,dispose(){close();ipcMain.removeAllListeners?.('maya:alert-choice')}};
}
