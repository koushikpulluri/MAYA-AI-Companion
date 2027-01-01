import {lstatSync,readdirSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';

export const scopes={
 memories:'Delete saved memories',
 planner:'Delete all planner data, including reminders, tasks, notes and timers',
 all:'Reset MAYA, including API profiles, memories, planner, settings, wake training, reply history, opt-outs and in-app browser sessions'
} as const;
export type Scope=keyof typeof scopes;
export function isScope(v:unknown):v is Scope{return typeof v==='string'&&Object.hasOwn(scopes,v)}
const settings=['gemini-profiles.bin','wake.bin','wa-replies.bin','whatsapp-consent-v1.json',
 'desktop-automation.json','companion.json','conversation-mode.json','character-choice.txt','talk.json','voice.json','appearance.json'];
export function eraseRecords(folder:string,scope:Scope){
 if(!isScope(scope)||lstatSync(folder).isSymbolicLink())throw Error('Invalid reset scope or location');
 const approved=new Set(scope==='all'?[...settings,'planner.bin','memories.bin']:scope==='planner'?['planner.bin']:['memories.bin']);
 for(const name of readdirSync(folder)){
  if(!approved.has(name.replace(/\.tmp$/,''))&&!(approved.has('planner.bin')&&/^planner\.bin\.[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(name)))continue;
  const path=join(folder,name);
  if(!lstatSync(path).isFile())throw Error('Unexpected file type');
  unlinkSync(path);
 }
}
type BrowserData={clearData():Promise<void>;clearStorageData():Promise<void>;clearCache():Promise<void>};
export async function clearLocal(folder:string,scope:Scope,partition:(name:string)=>BrowserData){
 if(scope==='all'){
  for(const name of ['persist:maya-local','persist:maya-browser','persist:maya-whatsapp']){
   const s=partition(name);
   await s.clearData();await s.clearStorageData();await s.clearCache();
  }
 }
 eraseRecords(folder,scope);
}
