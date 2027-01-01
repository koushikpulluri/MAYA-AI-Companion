import {BrowserWindow,session,Menu,shell} from 'electron';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';

import {lookupChat,chatStep} from './chatLookup.cjs';
export type WaRequest={op:'lookup';name:string;reply:boolean}|{op:'cancelLookup'}|{op:'named';enabled:boolean}|{op:'status'|'browser'|'open'|'disconnect'|'confirm'|'close'}|{op:'consent';checks:boolean[]};
export type WaState={named?:boolean;line?:string;issue?:string;allowed:boolean;linked:boolean;state:'closed'|'loading'|'open'|'unsupported'|'failed'};
const origin='https://web.whatsapp.com';
// Keep the Chromium version supplied by this installation. Product tokens
// inserted by the Electron shell can confuse the Web client's browser check.
export function chromiumAgent(original:string){
 const parts=/^(.*?\(KHTML, like Gecko\)) .*?\b(Chrome\/[\d.]+) .*?\b(Safari\/[\d.]+)/.exec(original);
 return parts?parts[1]+' '+parts[2]+' '+parts[3]:original;
}
export function allowedPage(url:string){
 try{return new URL(url).origin===origin&&url.startsWith(origin+'/')}catch{return false}
}
export function consented(checks:unknown){
 return Array.isArray(checks)&&checks.length===5&&checks.filter(v=>v===true).length===5;
}
export function whatsapp(folder:string,update:(v:WaState,text?:string)=>void){
 const file=join(folder,'whatsapp-consent-v1.json');
 let named=false,serial=0;
 let allowed=false,linked=false,view:BrowserWindow|undefined,clearing=false;
 let state:WaState['state']='closed';
 try{
  const saved=JSON.parse(readFileSync(file,'utf8'));
  allowed=saved.version===1&&saved.accepted===true;
  named=allowed&&saved.named===true;
  linked=allowed&&saved.confirmed===true;
 }catch{}
 const snapshot=():WaState=>({allowed,linked,state,named});
 function save(confirmed:boolean){
  writeFileSync(file,JSON.stringify({version:1,accepted:true,confirmed,named}));
  allowed=true;linked=confirmed;
 }
 function cancel(){serial++}
 function close(){cancel();
  const w=view;view=undefined;state='closed';
  if(w&&!w.isDestroyed())w.destroy();
 }
 function makeSession(){
  const web=session.fromPartition('persist:maya-whatsapp');
  web.setUserAgent(chromiumAgent(web.getUserAgent()));
  web.setPermissionCheckHandler(()=>false);
  web.setPermissionRequestHandler((_w,_p,reply)=>reply(false));
  web.setDisplayMediaRequestHandler((_req,reply)=>reply({}));
  return web;
 }
 let partition:Electron.Session|undefined;
 function open(){
  if(view&&!view.isDestroyed()&&state!=='failed'&&state!=='unsupported'){if(view.isMinimized())view.restore();view.show();view.focus();return}
  close();
  if(!partition){
   partition=makeSession();
   partition.on('will-download',e=>e.preventDefault());
  }
  const w=view=new BrowserWindow({title:'WhatsApp Web',width:1060,height:740,autoHideMenuBar:true,
   webPreferences:{session:partition,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,devTools:false,webviewTag:false}});
  w.setContentProtection(true);
  const wc=w.webContents;
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  wc.on('will-navigate',(e,url)=>{if(!allowedPage(url))e.preventDefault()});
  wc.on('will-redirect',(e,url)=>{if(!allowedPage(url))e.preventDefault()});
  wc.on('context-menu',(_e,params)=>{
   if(!allowed||w!==view||!allowedPage(wc.getURL())||params.isEditable||!params.selectionText.trim())return;
   const text=params.selectionText.slice(0,6000);
   Menu.buildFromTemplate([{label:'Review selection in MAYA',click(){
    if(allowed&&w===view&&allowedPage(wc.getURL()))update(snapshot(),text);
   }},{role:'copy'}]).popup({window:w});
  });
  const change=(next:WaState['state'])=>{if(w===view){state=next;update(snapshot())}};
  w.on('closed',()=>{if(w===view){if(state!=='unsupported')change('closed');view=undefined}});
  wc.on('did-start-loading',()=>change('loading'));
  wc.on('did-finish-load',async()=>{
   if(w!==view||!allowedPage(wc.getURL())){change('failed');return}
   // Only inspect browser upgrade links. Do not read the QR, messages, or cookies.
   const url=wc.getURL();
   let unsupported=/^\/unsupported(?:\/|$)/i.test(new URL(url).pathname);
   try{
    if(!unsupported)unsupported=await wc.executeJavaScriptInIsolatedWorld(1001,[{code:
     `Boolean(document.querySelector('a[href*="google.com/chrome"],a[href*="google.com/intl/"][href*="/chrome"]') &&
      document.querySelector('a[href*="mozilla.org"],a[href*="opera.com"],a[href*="microsoft.com/edge"]'))`}]);
   }catch{change('failed');return}
   if(w!==view||wc.getURL()!==url)return;
   if(unsupported){
    change('unsupported');w.destroy();return;
   }
   change('open');
  });
  wc.on('render-process-gone',()=>change('failed'));
  state='loading';
  void w.loadURL(origin+'/').catch(()=>change('failed'));
 }
 async function request(a:WaRequest){
  if(a?.op==='status')return snapshot();
  if(clearing)throw Error('Disconnect in progress');
  if(a?.op==='disconnect'){
   clearing=true;
   try{
    close();named=false;allowed=false;linked=false;
    rmSync(file,{force:true});
    const web=partition??makeSession();
    await web.clearData();await web.clearCache();
   }finally{clearing=false;update(snapshot())}
  }else if(a?.op==='consent'){
   if(!consented(a.checks))throw Error('Consent required');
   save(false);open();
  }else if(!allowed)throw Error('Consent required');
  else if(a.op==='cancelLookup')cancel();
  else if(a.op==='named'){
   cancel();named=a.enabled===true;
   try{save(linked)}catch(e){named=false;throw e}
  }else if(a.op==='lookup'){
   if(!named||typeof a.name!=='string'||!a.name.trim()||a.name.length>80||/[\x00-\x1f]/.test(a.name))throw Error('Check permission and contact name.');
   open();
   const w=view,id=++serial;
   if(!w)throw Error('No window');
   const check=()=>{if(id!==serial||!allowed||!named||view!==w||w.isDestroyed())throw Error('Lookup cancelled.')};
   try{
    const line=await lookupChat(async step=>{
     check();
     if(state==='loading'&&step==='ready')return 'wait';
     const wc=w.webContents;
     if(state!=='open'||!allowedPage(wc.getURL()))throw Error('Open WhatsApp and sign in first.');
     const code='('+chatStep.toString()+')('+JSON.stringify(step)+','+JSON.stringify(a.name)+')';
     const result=await wc.executeJavaScriptInIsolatedWorld(1002,[{code}]);
     check();return result;
    },a.reply===true);
    check();return {...snapshot(),line};
   }catch(e){return {...snapshot(),issue:e instanceof Error&&e.message.length<110?e.message:'WhatsApp changed. Select the message manually.'}}
  }else if(a.op==='browser')await shell.openExternal(origin+'/');
  else if(a.op==='open')open();
  else if(a.op==='confirm'&&state==='open')save(true);
  else if(a.op==='close')close();
  else throw Error('Invalid WhatsApp action');
  return snapshot();
 }
 return {request,close,cancel,allowed:()=>allowed};
}
