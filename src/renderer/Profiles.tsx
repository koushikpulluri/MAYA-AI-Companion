import {clearProfileState} from './exchange';
import {useEffect, useRef, useState} from 'react';
import type {Action,Snapshot} from '../desktop/profiles.cjs';

export function useProfiles(){
  const [state,setState]=useState<Snapshot>();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  const lock=useRef(false);
  async function run(action:Action){
    if(lock.current) return false;
    lock.current=true;
    setPending(true);
    setError('');
    try{
      const next=await window.maya.profiles(action);
      if(next.error){
        setError(next.error);
        if(action.op==='list') setState(undefined);
        return false;
      }
      if(action.op==='replace'||action.op==='delete')clearProfileState(action.id);
      setState(next);
      return true;
    }catch{
      setError('Could not reach protected storage. Try again.');
      return false;
    }finally{lock.current=false;setPending(false);}
  }
  useEffect(()=>{void run({op:'list'});},[]);
  return {state,pending,error,run};
}
export type Account = ReturnType<typeof useProfiles>;

export function Profiles({account}:{account:Account}){
  const {state,pending,error,run}=account;
  const [edit,setEdit]=useState<string|null>(state?.profiles.length?null:'new');
  const [remove,setRemove]=useState('');
  const [show,setShow]=useState(false);
  const secret=useRef<HTMLInputElement>(null);
  const name=useRef<HTMLInputElement>(null);
  function mode(id:string|null){
    setEdit(id);setShow(false);setRemove('');
    if(secret.current) secret.current.value='';
  }
  if(!state) return <section><h3>API profiles</h3><p role="alert">{error||'Checking local storage…'}</p>
    <button disabled={pending} onClick={()=>run({op:'list'})}>Retry</button></section>;
  const active=state.profiles.find(p=>p.id===state.active);
  const replacing=state.profiles.find(p=>p.id===edit);
  async function submit(){
    const key=secret.current?.value.trim()??'';
    setShow(false);
    const ok=await run(replacing?{op:'replace',id:replacing.id,key}:{op:'add',name:name.current?.value??'',key});
    if(ok) mode(null);
  }
  return <section className="profiles">
    <div className="row"><h3>{state.first?'Set up your key':'API profiles'}</h3>
      <small>{active?'Profile selected':'Offline'}</small></div>
    {state.first && <button disabled={pending} id="offline" onClick={async()=>{
      if(await run({op:'offline'})) mode(null);
    }}>Continue offline</button>}
    <p>Use a free-tier project from Google AI Studio. A test sends the key to Google to list models. No conversation is sent. This does not check billing or Live access.</p>
    {!state.secure && <p role="alert">Windows encryption unavailable. Key storage disabled.</p>}
    <fieldset disabled={pending}>
      {state.profiles.map(p=><div className="profile" key={p.id}>
        <div className="row"><strong>{p.name}</strong><small>{active===p?'Active':'Stored'}</small></div>
        {remove===p.id?<><p>Delete this profile from this PC? The key stays valid at Google.</p>
          <div className="actions"><button className="danger" onClick={async()=>{
            if(await run({op:'delete',id:p.id,confirmed:true})) mode(state.profiles.length===1?'new':null);
          }}>Confirm delete</button><button onClick={()=>setRemove('')}>Cancel</button></div></>:
        <div className="actions">
          {active!==p && <button onClick={()=>{mode(null);void run({op:'select',id:p.id})}}>Use</button>}
          <button onClick={()=>{mode(null);void run({op:'test',id:p.id})}}>Test connection</button>
          <button onClick={()=>mode(p.id)}>Replace</button>
          <button className="danger" onClick={()=>{mode(null);setRemove(p.id)}}>Delete</button>
        </div>}
      </div>)}
      {edit && state.secure?<div className="entry" key={edit}>
        {replacing?<p>Replace the key for <strong>{replacing.name}</strong>. The current key stays until the check passes.</p>:
          <label>Profile name<input ref={name} placeholder="Personal" autoComplete="off" maxLength={32}
            defaultValue={state.profiles.length?'':'Personal'}/></label>}
        <label htmlFor="new-key">Gemini API key</label>
        <div className="row"><input id="new-key" ref={secret} autoComplete="off" spellCheck={false}
          type={show?'text':'password'} placeholder="Paste a new key here" maxLength={256}/>
          <button aria-pressed={show} onClick={()=>setShow(!show)}>{show?'Hide':'Show'}</button></div>
        <p>Saved with Windows encryption on this PC. Never share your key in chat.</p>
        <div className="actions"><button className="primary" onClick={submit}>{replacing?'Test and replace':'Test and save'}</button>
          {!state.first && <button onClick={()=>mode(null)}>Cancel</button>}</div>
      </div>:!remove && state.secure && <button className="primary" onClick={()=>mode('new')}>Add profile</button>}
      {active && <button id="offline" onClick={async()=>{
        if(await run({op:'offline'})) mode(null);
      }}>Switch to offline</button>}
    </fieldset>
    <output role="status" className={error?'problem':''}>{pending?'Checking…':error||state.message}</output>
  </section>;
}
