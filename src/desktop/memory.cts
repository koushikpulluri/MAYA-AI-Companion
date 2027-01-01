import {readFileSync,writeFileSync,renameSync,rmSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import type {SafeStorage} from 'electron';

type Cipher=Pick<SafeStorage,'isEncryptionAvailable'|'encryptString'|'decryptString'>;
export type Entry={id:string;category:string;text:string;updated:number;recall?:boolean};
export type MemoryAction={op:'recall';id:string;enabled:boolean;confirmed:true}|{op:'list'}|{op:'delete';id:string;confirmed:true}|
  {op:'save';id?:string;category:string;text:string;confirmed:true};
export type Result={items:Entry[];error?:string};
const normalize=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ');
const valid=(category:string,text:string)=>['Personal','Preference','Project','Goal','Instruction','Important date','Identity','Relationship','Life','Milestone','Behavior'].includes(category)
  && typeof text==='string'&&text.length<=500&&!!normalize(text);
export function memoryStore(folder:string,cipher:Cipher){
  const path=join(folder,'memories.bin');
  function read():Entry[]{
    try{if(statSync(path).size>4*1024*1024)throw Error()}
    catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e}
    const data=JSON.parse(cipher.decryptString(readFileSync(path)));
    if(data.version!==1||!Array.isArray(data.items)||data.items.length>500||
      !data.items.every((x:Entry)=>x&&typeof x.id==='string'&&x.id.length===36&&
        Number.isSafeInteger(x.updated)&&valid(x.category,x.text))||
      new Set(data.items.map((x:Entry)=>x.id)).size!==data.items.length)throw Error();
    return data.items;
  }
  return (action:MemoryAction):Result=>{
    let items:Entry[];
    try{
      if(!cipher.isEncryptionAvailable())throw Error();
      items=read();
    }catch{return {items:[],error:'Cannot unlock local memories. Existing data was left unchanged.'}}
    const fail=(error:string)=>({items,error});
    if(action?.op==='list')return {items};
    if(action?.confirmed!==true)return fail('Review and confirm the change first.');
    const old=items.find(item=>item.id===action.id);
    let next:Entry[];
    if(action.op==='recall'&&old&&typeof action.enabled==='boolean'){
      if(action.enabled&&!old.recall&&items.filter(x=>x.recall===true).length>=8)
        return fail('Only eight memories can be shared. Turn one off first.');
      next=items.map(x=>x===old?{...x,recall:action.enabled}:x);
    }
    else if(action.op==='delete'&&old)next=items.filter(item=>item!==old);
    else if(action.op==='save'&&(action.id===undefined||old)&&valid(action.category,action.text)){
      const text=normalize(action.text);
      if(items.some(item=>item!==old&&normalize(item.text).toLowerCase()===text.toLowerCase()))
        return fail('That memory already exists.');
      if(!old&&items.length>=500)return fail('Memory limit reached. Remove an entry first.');
      next=[{id:old?.id??randomUUID(),text,category:action.category,updated:Date.now()},...items.filter(item=>item!==old)];
    }else return fail('Invalid memory. Reopen Memories and try again.');
    try{
      const bytes=cipher.encryptString(JSON.stringify({version:1,items:next}));
      if(bytes.length>4*1024*1024)return fail('Memory storage limit reached.');
      writeFileSync(path+'.tmp',bytes,{flush:true});
      renameSync(path+'.tmp',path);
    }catch{return fail('Could not save. Check available disk space and retry.')}
    finally{try{rmSync(path+'.tmp',{force:true})}catch{/* encrypted temporary file */}}
    return {items:next};
  };
}
