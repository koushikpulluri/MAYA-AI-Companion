import {BrowserWindow,ipcMain,screen} from 'electron';
import {join} from 'node:path';
import * as fs from 'node:fs';
import {pathToFileURL} from 'node:url';

type Rect={x:number;y:number;width:number;height:number};
export function fitCompanion(b:Rect,area:Rect,op='fit'){
 const cap=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
 const step=op==='grow'?1:op==='shrink'?-1:0;
 const width=cap(op==='defaultSize'?290:b.width+step*36,220,Math.min(650,area.width));
 const height=cap(op==='defaultSize'?418:b.height+step*52,260,Math.min(850,area.height));
 // Anchor the nearest horizontal edge and the bottom so controls stay reachable.
 const right=b.x+b.width/2>area.x+area.width/2;
 const x=cap(right?b.x+b.width-width:b.x,area.x,area.x+area.width-width);
 const y=cap(b.y+b.height-height,area.y,area.y+area.height-height);
 return {x,y,width,height};
}
export function companion(main:BrowserWindow,dir:string){
 let child:BrowserWindow|undefined;
 const page=join(__dirname,'../index.html'),prefs=join(dir,'companion.json');
 let face=false,subtitle=true,transparent=false;
 let view={due:0,sharing:false,phase:'Idle',second:false,caption:'',busy:false,muted:false};
 function save(){
   if(!child||child.isDestroyed())return;
   try{fs.writeFileSync(prefs,JSON.stringify({...child.getBounds(),face,subtitle}))}catch{/* keep current window */}
 }
 function push(){
   if(!child||child.isDestroyed())return;
   const b=child.getBounds(),area=screen.getDisplayMatching(b).workArea;
   const same=(op:string)=>{const r=fitCompanion(b,area,op);return r.width===b.width&&r.height===b.height};
   child.webContents.send('companion-state',{...view,face,subtitle,transparent,
     size:Math.round((b.height-110)*100/308),min:same('shrink'),max:same('grow')});
 }
 function close(){if(child&&!child.isDestroyed()){save();child.destroy()}child=undefined}
 function msg(op:string){
   if(!child)return;
   if(op==='ready')push();
   if(['grow','shrink','defaultSize'].includes(op)){
     const b=child.getBounds();
     child.setBounds(fitCompanion(b,screen.getDisplayMatching(b).workArea,op));
     save();push();return;
   }
   if(op==='planner'){msg('restore');main.webContents.send('maya:voice','companion',{kind:'planner'});return}
   if(op==='restore'){close();if(main.isMinimized())main.restore();main.show();main.focus();return}
   if(op==='face'){face=!face;save();push()}
   if(op==='subtitles'){subtitle=!subtitle;save();push()}
   if(op==='pass'||op==='catch'){transparent=op==='pass';child.setIgnoreMouseEvents(transparent,{forward:true})}
   if(['screen','talk','mic','stop'].includes(op))main.webContents.send('maya:voice','companion',{kind:op});
 }
 function toggle(){
   if(child){msg('restore');return}
   const desktop=screen.getDisplayMatching(main.getBounds()).workArea;
   let bounds={width:290,height:418,x:desktop.x+desktop.width-310,y:desktop.y+desktop.height-438};
   try{
     const b=JSON.parse(fs.readFileSync(prefs,'utf8'));
     face=b.face===true;subtitle=b.subtitle!==false;
     if([b.x,b.y,b.width,b.height].every(Number.isInteger)&&b.width>=220&&b.width<=650&&b.height>=260&&b.height<=850&&screen.getAllDisplays().some(d=>b.x>=d.workArea.x&&b.y>=d.workArea.y&&b.x+100<d.workArea.x+d.workArea.width&&b.y+90<d.workArea.y+d.workArea.height))bounds={x:b.x,y:b.y,width:b.width,height:b.height};
   }catch{}
   bounds=fitCompanion(bounds,screen.getDisplayMatching(bounds).workArea);
   transparent=false;
   const w=child=new BrowserWindow({...bounds,title:'MAYA companion',icon:join(__dirname,'..','avatar1.ico'),transparent:true,frame:false,hasShadow:false,skipTaskbar:true,alwaysOnTop:true,minWidth:220,minHeight:260,maxWidth:650,maxHeight:850,show:false,
     webPreferences:{session:main.webContents.session,nodeIntegration:false,contextIsolation:true,sandbox:true,devTools:false,preload:join(__dirname,'floatingPreload.cjs')}});
   w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   w.webContents.on('will-navigate',e=>e.preventDefault());
   w.on('moved',()=>{save();push()});w.on('resized',()=>{save();push()});w.on('closed',()=>{if(child===w){child=undefined;if(!main.isDestroyed()&&main.isMinimized())main.restore()}});
   w.loadFile(page,{hash:'companion'}).then(()=>{if(child===w){push();w.showInactive();main.minimize()}}).catch(close);
 }
 ipcMain.on('companion-command',(e,op)=>{
   if(child&&e.sender===child.webContents&&e.senderFrame===child.webContents.mainFrame&&e.senderFrame?.url===pathToFileURL(page).href+'#companion')msg(op);
 });
 return {ensure(){if(!child)toggle()},toggle,close,active:()=>!!child,update:(data:typeof view)=>{view=data;push()},dispose(){close();ipcMain.removeAllListeners('companion-command')}};
}
