import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {check, type Step} from './actions.cjs';

const routineApps=/^(calculator|calc|arduino ide|notepad|settings|file explorer|google chrome|microsoft edge|visual studio code|paint|word|excel|powerpoint|spotify)$/i;
export function direct(steps:Step[],session=false){
  return steps.every(s=>{
    if(s.action==='folder'||s.action==='write'&&/\.txt$/i.test(s.target))return true;
    if(session&&s.action==='type'&&/^notepad$/i.test(s.target)&&s.value?.trim())return true;
    if(session&&['draft','mailEdit','compose','mailSearch','reviewSend','mailFormat'].includes(s.action))return true;
    if(s.action==='open')return routineApps.test(s.target);
    if(s.action==='close')return /^(calculator|calc|calculatorapp|notepad|arduino ide|visual studio code|paint|word|excel|powerpoint)$/i.test(s.target);
    if(s.action==='volume'||s.action==='brightness')return +s.target>=10&&+s.target<=80;
    return ['website','youtube','google','focus','minimize','maximize','mute','unmute','showDesktop','videoResult','player','seek','speed','guide','scroll','back','forward','tab','point','annotate','desktopScroll','windowList','inspect'].includes(s.action);
  });
}
export function desktopPlan(steps:Step[],last:string){
  const out:Step[]=[];
  for(const [i,step] of steps.entries()){
    const next=steps[i+1];
    if(step.action==='compose'&&next?.action==='draft')continue;
    if(step.action==='click'&&/^(google chrome|chrome|gmail)$/i.test(step.target)&&/^compose$/i.test(step.value||'')){
      if(!['compose','draft'].includes(next?.action||''))out.push({action:'compose',target:''});
      continue;
    }
    if(step.action==='click'&&/^(google chrome|chrome|youtube)$/i.test(step.target)&&/^(play|pause|mute|unmute)$/i.test(step.value||'')){
      out.push({action:'player',target:step.value!.toLowerCase()});continue;
    }
    if(step.action==='website'&&next&&(step.target.toLowerCase()===next.action||step.target.toLowerCase()==='gmail'&&['draft','compose'].includes(next.action)))continue;
    if(step.action==='open'&&/^google chrome$/i.test(step.target)&&next&&['website','google','youtube','draft'].includes(next.action))continue;
    if(step.action==='open')last=step.target;
    if(step.action==='close'&&/^(it|last|(?:the |that |this )?(?:app|application|window))$/i.test(step.target)){
      check(last,'Say the name of the application to close.');
      out.push({...step,target:last});
    }else out.push(step);
  }
  return out;
}
export function chromePath(){
  for(const folder of [process.env.ProgramW6432,process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA]){
    if(!folder)continue;
    const exe=join(folder,'Google','Chrome','Application','chrome.exe');
    if(existsSync(exe))return exe;
  }
  throw Error('Google Chrome was not found in the Windows installation folders. Install Chrome or check its installation path.');
}
export async function chrome(url:string,signal:AbortSignal){
  check(!url||new URL(url).protocol==='https:');
  signal.throwIfAborted();
  const exe=chromePath();
  await new Promise<void>((ok,fail)=>{
    const child=spawn(exe,url?[url]:[],{detached:true,stdio:'ignore',shell:false});
    child.once('error',()=>fail(Error('Windows could not start Google Chrome.')));
    child.once('spawn',()=>{child.unref();ok()});
  });
  return 'Requested in Google Chrome.';
}
