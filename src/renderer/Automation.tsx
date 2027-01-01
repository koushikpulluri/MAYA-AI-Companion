import {useEffect,useSyncExternalStore} from 'react';

import type {automation} from '../desktop/automation.cjs';
type State=Awaited<ReturnType<ReturnType<typeof automation>['request']>>;
export type AutoBridge={auto:(a:unknown)=>Promise<State>};
let state:State|undefined;
const listeners=new Set<()=>void>();
function subscribe(cb:()=>void){listeners.add(cb);return ()=>{listeners.delete(cb)}}
function useStateSnapshot(){return useSyncExternalStore(subscribe,()=>state)}
let serial=0,applied=0;
export async function task(op:string,args:object={}){
  if(!window.maya?.auto)return;
  const id=++serial;
  const next=await window.maya.auto({op,...args});
  if(applied>id)return;
  applied=id;
  if(op==='state'&&state?.error)next.error=state.error;
  if(JSON.stringify(next)!==JSON.stringify(state)){state=next;listeners.forEach(fn=>fn())}
}
export function useObservation(){const s=useStateSnapshot();return {enabled:s?.observe,active:s?.activeTask??0}}
export function useWorking(){return !!useStateSnapshot()?.status}
export function TaskDiagnostics(){
  const s=useStateSnapshot();
  return <details><summary>Automation troubleshooting</summary>
    <p>Local session only. Times, actions and status. No entered text or page contents.</p>
    {s?.recent?.map((line,i)=><p key={i}>{line}</p>)}
    <button onClick={()=>task('clearDiagnostics')}>Clear diagnostics</button>
  </details>
}
export function Float(){
  const s=useStateSnapshot();
  return <button onClick={()=>task('float')} title="Toggle transparent companion">{s?.float?'Restore':'Float'}</button>
}
export function Automation(){
  const s=useStateSnapshot();
  if(!s)return null;
  const {c}=s;
  return <div className="autoPanel">
    <h3>Computer control</h3>
    <p>One switch for voice and keyboard. Routine commands run directly on your desktop. Sensitive actions still need review.</p>
    <button aria-pressed={c.enabled} onClick={()=>task(c.enabled?'disable':'enable')}>{c.enabled?'Disable automation':'Enable automation'}</button>
    {c.enabled&&<>
      <button aria-pressed={s.observe} onClick={()=>task('observe')}>{s.observe?'Revoke task observation':'Allow task observation this session'}</button>
      <p>During tasks MAYA checks controls and pages. For requested highlights and Compose, local text recognition may read the selected Chrome or Calculator window. Images used for this check stay on this computer. Requested results including page text can go to the voice service. Screen images require separate sharing.</p>
      <p>Say "Stop automation" or use {s.hot?'Ctrl + Alt + Shift + X':'Stop task'}. Completed steps stay in effect.</p>
      <details><summary>Activity and file access</summary>
      <button onClick={()=>task('root')}>Choose folder for other file tasks</button>
      <p>{c.root||'New folders and text files default to Desktop.'}</p>
      {!!s.chromeOnline&&<button onClick={()=>task('removeChrome')}>Remove legacy Chrome registration</button>}
      {!!s.undo&&<button onClick={()=>task('undo')}>Undo last move ({s.undo})</button>}
      <h3>Session activity</h3>
      <button onClick={()=>task('history')}>{c.history?'Clear and turn off history':'Enable history'}</button>
      {s.history.map((x,i)=><p key={i}>{x}</p>)}
      </details>
    </>}
  </div>
}
export function TaskReview({interactive=false}:{interactive?:boolean}){
  const s=useStateSnapshot();
  const fast=interactive||!!(s?.activeTask||s?.pending||s?.status||s?.paused);
  useEffect(()=>{
    let done=false,timer:number;
    async function poll(){
      try{await task('state')}catch{/* A closing window may have released its IPC handlers. */}
      if(!done)timer=window.setTimeout(poll,fast?250:1000);
    }
    void poll();
    return ()=>{done=true;clearTimeout(timer)};
  },[fast]);
  if(!s)return null;
  const p=s.pending;
  if(!p&&!s.status&&!s.result&&!s.error)return null;
  return <div className={'taskOverlay'+(p?' review':'')}><div className="autoPanel" role="dialog" aria-label="Automation">
    {p&&<><h3>Review task</h3><p>{p.background?'Background browsing':'Desktop mode'} · Check every step before approving.</p>
      {s.c.root&&<p>Work folder · {s.c.root}</p>}
      {p.steps.some(x=>['move','rename','recycle'].includes(x.action))&&<p>These steps remove files from their current locations. Check each path.</p>}
      <ol>{p.steps.map((step,i)=><li key={i}><b>{step.action}</b> {step.target}<pre>{[step.value,step.body].filter(Boolean).join('\n')}</pre></li>)}</ol>
      {p.steps.some(x=>x.action==='draft')&&<p>Gmail opens in Chrome. Gmail may save drafts online. You send manually.</p>}</>}
    {s.paused&&<button onClick={()=>task('resumeTask')}>Resume task</button>}
    {s.status&&<strong>{s.observe?'Observing · ':''}{s.status}</strong>}
    <pre>{s.error||s.result}</pre>
    <div className="autoRow">
      {p||s.status?<button onClick={()=>task('stop')}>{p?'Cancel':'Stop task'}</button>:<button onClick={()=>task('dismiss')}>Dismiss</button>}
      {p&&<button className="primary" onClick={()=>task('approve',{id:p.id})}>Approve and run</button>}

    </div>
  </div></div>
}
