import {existsSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import type {SafeStorage} from 'electron';
import {acknowledgement,businessConfig,sendBusiness,webhook,type Inbound} from './business.cjs';
import {reviewChat} from './review.cjs';
export type Mode='Off'|'Assistant'|'Busy'|'Always Active';
type RecordItem={time:number;recipient:string;body:string;status:'Copied draft'|'Pending'|'API accepted'|'Unconfirmed'|'Held'};
type Store={history:RecordItem[];seen:[string,number][];paused:string[];cooldowns:[string,number][]};
export type DeskAction={op:'status'|'clear'|'stop'}|{op:'mode';mode:Mode;minutes?:number;confirm?:boolean}|{op:'copied';recipient:string;body:string}|{op:'takeover';recipient:string};
export type DeskState={mode:Mode;until:number;configured:boolean;history:RecordItem[];problem:string;paused:number};
export function messageDesk(folder:string,cipher:Pick<SafeStorage,'isEncryptionAvailable'|'encryptString'|'decryptString'>,notify:()=>void,cfg=businessConfig(),clock=Date.now,send=sendBusiness,listen=webhook){
 const file=join(folder,'wa-replies.bin');
 let data:Store={history:[],seen:[],paused:[],cooldowns:[]};
 let server:ReturnType<typeof webhook>|undefined,expiry:ReturnType<typeof setTimeout>|undefined;
 let mode:Mode='Assistant',until=0,problem='',loaded=false,epoch=0;
 const pending=new Map<string,AbortController>();
 function load(){
  if(loaded)return;
  if(!cipher.isEncryptionAvailable())throw Error('Encryption unavailable');
  if(existsSync(file))data=JSON.parse(cipher.decryptString(readFileSync(file)));
  loaded=true;
 }
 function save(){
  if(!loaded||!cipher.isEncryptionAvailable())throw Error('Protected history unavailable');
  data.history=data.history.slice(0,100);
  const tmp=file+'.tmp';
  try{writeFileSync(tmp,cipher.encryptString(JSON.stringify(data)));renameSync(tmp,file)}
  finally{rmSync(tmp,{force:true})}
 }
 function stop(){
  epoch++;mode='Off';until=0;clearTimeout(expiry);
  for(const c of pending.values())c.abort();
  pending.clear();server?.close();server?.closeAllConnections();server=undefined;
 }
 function fault(msg:string){stop();problem=msg;notify()}
 function active(){return mode==='Always Active'||mode==='Busy'&&clock()<until}
 function take(number:string){
  if(!data.paused.includes(number))data.paused.push(number);
  pending.get(number)?.abort();
 }
 function receive(m:Inbound){
  if(!active()||!cfg)return;
  try{
   load();
   const now=clock(),age=now-m.time;
   if(age< -30000||age>300000||data.seen.some(([id])=>id===m.id))return;
   data.seen=data.seen.filter(([,at])=>now-at<600000);
   data.seen.push([m.id,now]);
   data.cooldowns=data.cooldowns.filter(([,at])=>now-at<1800000);
   if(/\b(stop|unsubscribe|agent|human|opt out|do not contact|remove me|no more messages)\b|ఆపండి/i.test(m.text))take(m.from);
   const body=acknowledgement(m.text,cfg.support);
   const held=!body||data.paused.includes(m.from)||pending.has(m.from)||data.cooldowns.some(([n])=>n===m.from)||data.cooldowns.length>=20;
   const row:RecordItem={time:now,recipient:m.from,body:held?'Review in Business inbox':body,status:held?'Held':'Pending'};
   data.history.unshift(row);
   if(!held)data.cooldowns.push([m.from,now]);
   save();notify();
   if(held)return;
   const c=new AbortController();pending.set(m.from,c);
   const timer=setTimeout(()=>c.abort(),10000);
   void send(cfg,m,body,c.signal).then(()=>{row.status='API accepted'},()=>{row.status='Unconfirmed'}).finally(()=>{
    clearTimeout(timer);if(pending.get(m.from)===c)pending.delete(m.from);
    if(!data.history.includes(row))return;
    try{save();notify()}catch{fault('Could not update protected history.')}
   });
  }catch{fault('Could not save protected history. Auto-replies stopped.')}
 }
 function snapshot():DeskState{return {mode,until,configured:!!cfg,history:data.history,problem,paused:data.paused.length}}
 async function request(a:DeskAction){
  if(a.op==='stop'){stop();notify();return snapshot()}
  load();
  switch(a.op){
   case 'status':break;
   case 'clear':data.history=[];save();break;
   case 'copied':{
    if(mode==='Off'||!a.body?.trim()||a.body.length>1900||typeof a.recipient!=='string'||a.recipient.length>100||reviewChat(a.body)?.sensitive)throw Error('Unsafe draft');
    const last=data.history[0];
    if(last?.recipient===a.recipient&&last.body===a.body&&clock()-last.time<30000)throw Error('Duplicate');
    data.history.unshift({time:clock(),recipient:a.recipient,body:a.body,status:'Copied draft'});save();break;
   }
   case 'takeover':if(!/^\d{7,15}$/.test(a.recipient))throw Error();take(a.recipient);save();break;
   case 'mode':{
    if(!['Assistant','Busy','Always Active','Off'].includes(a.mode))throw Error();
    if(a.mode==='Assistant'||a.mode==='Off'){stop();mode=a.mode;problem='';break}
    if(!cfg||a.confirm!==true)throw Error('Business setup required');
    const minutes=a.minutes??60;
    if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('Invalid duration');
    stop();save();problem='';
    const current=epoch;
    const s=server=listen(cfg,receive);
    await new Promise<void>((resolve,reject)=>{
     s.once('error',()=>{if(epoch===current)fault('Webhook unavailable. Check port 48773.');reject(Error('Webhook unavailable'))});
     s.once('close',()=>reject(Error('Stopped')));
     s.listen(48773,'127.0.0.1',resolve);
    });
    if(current!==epoch)throw Error('Stopped');
    mode=a.mode;
    if(mode==='Busy'){
     until=clock()+minutes*60000;
     expiry=setTimeout(()=>{stop();mode='Assistant';notify()},minutes*60000);
    }
    break;
   }
   default:throw Error('Invalid request');
  }
  if(a.op!=='status')notify();
  return snapshot();
 }
 function disconnect(){stop();notify();if(existsSync(file)){load();data.history=[];save()}}
 return {request,stop,disconnect,snapshot};
}

export async function suggest(text:string,style:string,key:string,request=fetch){
 const r=reviewChat(text);
 if(!r||r.hold||!['Professional','Warm','Casual','Neutral'].includes(style))throw Error('Hold');
 // Closed vocabulary only. The contact, messages, dates, previous turns and drafts stay local.
 const hints={style,language:r.language,topic:r.category,question:r.question,request:r.task,tone:r.tone};
 const response=await request('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
  headers:{'x-goog-api-key':key,'Content-Type':'application/json'},
  body:JSON.stringify({contents:[{parts:[{text:'Write one short courteous assistant reply, in the indicated language. Tenglish means Telugu in Latin script. Acknowledge or ask for clarification only. Never promise an action, confirm plans, invent details or use a signature. Return plain text only. '+JSON.stringify(hints)}]}],generationConfig:{maxOutputTokens:300}})
 });
 if(!response.ok)throw Error('Service unavailable');
 const data=await response.json() as {candidates?:{content?:{parts?:{text:string;thought?:boolean}[]}}[]};
 const line=data.candidates?.[0]?.content?.parts?.find(p=>!p.thought)?.text?.trim();
 if(!line||line.length>500||reviewChat(line)?.hold)throw Error('No suitable reply');
 return line;
}
