import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { SafeStorage } from 'electron';

type Cipher = Pick<SafeStorage,'encryptString'|'decryptString'|'isEncryptionAvailable'>;
type Profile = {id:string; name:string; key:string};
type Vault = { active:string|null; profiles:Profile[] };
export type Intro={name:string;avatar:string;voice:string;natural:boolean};
export type Action = {op:'list'|'offline';intro?:Intro} | {op:'add';intro?:Intro;name:string;key:string} |
  {op:'replace';id:string;key:string} | {op:'select'|'test';id:string} |
  {op:'delete';id:string;confirmed:true};
export type Snapshot = {
  first:boolean; secure:boolean; active:string|null;
  profiles:{id:string;name:string}[];
  error?:string; message?:string;
};

export async function checkGoogle(key:string, request=fetch):Promise<string|undefined>{
  const timeout=AbortSignal.timeout(10000);
  try {
    const response=await request('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',{
      headers:{'x-goog-api-key':key},signal:timeout,redirect:'error',credentials:'omit'
    });
    if(!response.ok){
      await response.body?.cancel();
      if(response.status===429) return 'Google rate limit or quota reached. Try later.';
      if(response.status===403) return 'Access denied. Check the project and key restrictions.';
      if([400,401].includes(response.status)) return 'Google rejected this request. Check the key.';
      return 'Google is unavailable. Try again later.';
    }
    const data=await response.json() as {models?:{name?:string}[]};
    if(!data.models?.[0]?.name?.startsWith('models/')) return 'No voice models returned. Check project access.';
  } catch {
    return timeout.aborted?'Connection timed out. Retry later.':'Cannot reach Google. Check your connection and retry.';
  }
}

const validKey=(v:unknown):v is string=>typeof v==='string' && /^[a-zA-Z0-9._-]{16,256}$/.test(v);
const validName=(v:unknown):v is string=>typeof v==='string' && /^[\p{L}\p{M}\p{N} _.-]{1,32}$/u.test(v) && !/^(AIza|AQ\.)/.test(v);
export function profileManager(folder:string, cipher:Cipher, check=checkGoogle){
  const file=join(folder,'gemini-profiles.bin');
  const offline=Buffer.from('MAYA-OFFLINE-1');
  let busy=false;
  const available=()=>!!cipher?.isEncryptionAvailable();
  function read(): Vault | undefined {
    let bytes:Buffer;
    try {bytes=readFileSync(file);}
    catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT') return; throw e;}
    if(bytes.equals(offline)) return {active:null,profiles:[]};
    if(!available()) throw Error();
    const v=JSON.parse(cipher.decryptString(bytes)) as Vault;
    if(!Array.isArray(v.profiles) || !v.profiles.every(p=>validName(p.name) && validKey(p.key)
      && typeof p.id==='string' && /^[a-f0-9-]{36}$/.test(p.id))
      || (v.active!==null && !v.profiles.some(p=>p.id===v.active))) throw Error();
    return v;
  }
  function save(v:Vault){
    if(v.profiles.length && !available()) throw Error();
    const bytes=v.profiles.length?cipher.encryptString(JSON.stringify(v)):offline;
    const tmp=file+'.tmp';
    try {writeFileSync(tmp,bytes,{mode:0o600});renameSync(tmp,file);}
    finally {rmSync(tmp,{force:true});}
  }
  function snapshot(v:Vault|undefined,message?:string):Snapshot {
    return {first:!v,secure:available(),active:v?.active??null,
      profiles:v?.profiles.map(({name,id})=>({name,id}))??[],message};
  }
  async function handle(a:Action):Promise<Snapshot>{
    const failure=(error:string):Snapshot=>({first:false,secure:false,active:null,profiles:[],error});
    if(busy) return failure('Another request is in progress.');
    busy=true;
    try{
      const current=read();
      if(a.op==='list') return snapshot(current);
      const v=current??{active:null,profiles:[]};
      const reject=(error:string)=>({...snapshot(v),error});
      const target='id' in a?v.profiles.find(p=>p.id===a.id):undefined;
      let message='';
      switch(a.op){
        case 'offline':
          v.active=null;message='Offline mode selected.';break;
        case 'add':
        case 'replace': {
          if(!available()) return reject('Windows encryption unavailable. No key saved.');
          if(!validKey(a.key)) return reject('Enter a valid key without spaces.');
          if(a.op==='replace'&&!target) return reject('Select an existing profile.');
          const name=a.op==='add'?a.name?.trim():target?.name;
          if(!validName(name)||name===a.key) return reject('Use a short profile name, for example Personal.');
          if(v.profiles.some(p=>p!==target && (p.key===a.key||p.name.toLowerCase()===name.toLowerCase())))
            return reject('This profile name or key already exists.');
          const error=await check(a.key);
          if(error) return reject(error);
          const entry=target??{id:randomUUID(),name,key:a.key};
          entry.key=a.key;
          if(!target) {v.profiles.push(entry);v.active=entry.id;}
          message='Model list check passed. Key saved on this PC.';break;
        }
        case 'test': {
          if(!target) return reject('Select a saved profile.');
          const error=await check(target.key);
          return error?reject(error):snapshot(v,'Model list check passed.');
        }
        case 'select':
          if(!target) return reject('Profile unavailable.');
          v.active=target.id;message='Active profile changed.';break;
        case 'delete':
          if(!target||a.confirmed!==true) return reject('Confirm deletion first.');
          v.profiles=v.profiles.filter(p=>p!==target);
          if(v.active===target.id) v.active=null;
          message='Profile removed from MAYA.';break;
        default:return reject('Unsupported action.');
      }
      save(v);
      return snapshot(v,message);
    }catch{
      return failure('Cannot access protected storage. No plaintext fallback. Retry with the original Windows account.');
    }finally{busy=false;}
  };

  return Object.assign(handle,{
    activeKey(id:string){
      if(busy)return;
      const vault=read();
      if(vault?.active===id)return vault.profiles.find(p=>p.id===id)?.key;
    }
  });
}
