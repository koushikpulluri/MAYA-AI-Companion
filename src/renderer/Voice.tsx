import {useEffect,useRef,useState} from 'react';
import type {TalkOptions} from '../desktop/voices.cjs';
import {Exchange,usage} from './exchange';
import {WakeInput} from './wakeInput';
import {matches} from './detector';

export function useTalk(onMic:(s:string)=>void,show:(s:string)=>void,restore?:(text:string)=>void){
  const [muted,setMuted]=useState(false);
  const [subtitle,caption]=useState('');
  useEffect(()=>{
    if(!subtitle)return;
    const timer=setTimeout(()=>caption(''),/[.!?。！？।]\s*$/u.test(subtitle)?3000:8000);
    return ()=>clearTimeout(timer);
  },[subtitle]);
  const [typed,setTyped]=useState(false);
  const [busy,setBusy]=useState(false);
  const [phase,setPhase]=useState('Idle');
  const active=useRef<Exchange|null>(null);
  const cancel=useRef<null|(()=>void)>(null);
  // While preferences load, remember a minimize without opening the mic.
  const keep=useRef<boolean|null>(false);
  const hiddenDuringSetup=useRef(false);
  const stop=()=>cancel.current?.();
  useEffect(()=>{
    const hide=()=>{
      if(!document.hidden)return;
      if(keep.current===null)hiddenDuringSetup.current=true;
      else if(!keep.current){
        // A maximized Chrome window can cover MAYA without minimizing it.
        const current=cancel.current;
        void window.maya.background('minimized').then(minimized=>{
          if(minimized&&current===cancel.current&&!keep.current)stop();
        }).catch(()=>{if(current===cancel.current&&!keep.current)stop()});
      }
    };
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',stop);
    const unregister=window.maya.halt(stop);
    return ()=>{
      unregister();
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',stop);
      stop();
    };
  },[]);

  async function message(text:string,jpeg?:string){
    caption('');
    if(jpeg&&cancel.current&&!typed)return phase==='Listening'&&await window.maya.screen({op:'frame',jpeg,question:text})===true;
    if(cancel.current&&(typed||!active.current))stop();
    if(cancel.current){
      if(!active.current)return false;
      try{return await active.current.sendText(text)}catch{return false}
    }
    // A standalone typed request gets one audio reply and never opens the microphone.
    return new Promise<boolean>(resolve=>{
      let ended=false,reply:Exchange|undefined;
      function finish(reason:string){
        if(ended)return;
        ended=true;cancel.current=null;
        setTyped(false);reply?.stop();setBusy(false);setPhase('Idle');show(reason);resolve(false);
      }
      cancel.current=()=>finish('Message stopped.');
      setTyped(true);setBusy(true);setPhase('Connecting');show('Sending message to the online service…');
      void window.maya.profiles({op:'list'}).then(async account=>{
        if(ended)return;
        if(account.error||!account.active)return finish(account.error||'Select a voice profile in Settings > Voice.');
        reply=new Exchange((s,done)=>{
          if(ended)return;
          if(done)return finish(s);
          if(s!=='Connecting'){
            resolve(true);setPhase(s);show(s);
          }
        },restore,caption);
        await reply.start(account.active,undefined,false,false,false,false,text,jpeg);
        if(!ended)resolve(true);
      }).catch(()=>finish('Unable to send. Check your voice profile.'));
    });
  }
  async function toggle(){
    if(cancel.current){stop();return}
    caption('');setMuted(false);
    let input:WakeInput|undefined,call:Exchange|undefined,ended=false;
    function finish(reason:string){
      if(ended)return;
      setMuted(false);setPhase('Idle');ended=true;cancel.current=null;active.current=null;
      input?.stop();call?.stop();
      if(keep.current)void window.maya.background('off').catch(()=>{});
      keep.current=false;
      onMic('Mic off');setBusy(false);show(reason);
    }
    cancel.current=()=>finish('Voice stopped.');
    keep.current=null;hiddenDuringSetup.current=document.hidden;
    setBusy(true);show('Checking voice setup...');
    try{
      const [account,options]=await Promise.all([window.maya.profiles({op:'list'}),window.maya.talk()]);
      if(ended)return;
      const id=account.active;
      if(account.error || !id)return finish(account.error || 'Select a voice profile in Settings > Voice.');
      const {continuous,interrupt,background}=options;
      const wake=options.wake?await window.maya.wake():null;
      if(ended)return;
      if(options.wake && !wake)return finish('Train and save in Settings > Voice, or turn off Wait for my wake phrase to talk directly.');
      const {wait}=usage(id);
      if(wait)return finish('Voice service paused. Retry in '+(wait<60?wait+'s':Math.ceil(wait/60)+' min')+'.');
      if(!background && (hiddenDuringSetup.current || document.hidden)&&await window.maya.background("minimized"))return finish('Voice stopped while minimized.');
      keep.current=background;

      function state(s:string){
        if(ended)return;
        setPhase(s);
        onMic(s==='Wake standby'?'Local mic on':s==='Listening'||s==='Thinking with mic on'||(interrupt&&['Speaking','Restoring audio','Waiting for speech'].includes(s))?'Mic on':
          s==='Opening microphone'?'Starting mic':'Mic off');
        const suffix=background?' (background enabled)':'';
        if(s==='Wake standby')show('Say “'+wake?.phrase+'” to start Live voice.'+suffix);
        else if(s==='Listening'||s==='Speaking')show(''+s+suffix);
        else if(s==='Thinking with mic on')show('Thinking');
        else show(s==='Connecting'?'Connecting...':s);
      }
      async function indicate(mode:'cloud'|'local'){
        if(background){
          try{
            if(!await window.maya.background(mode))finish('Tray unavailable. Turn off background voice and retry.');
          }catch{finish('Could not start background voice.')}
        }
        return !ended;
      }
      async function connect(){
        if(ended||call)return;
        input?.stop();input=undefined;
        state('Connecting');
        if(!await indicate('cloud') || ended)return;
        call=active.current=new Exchange((s,done)=>done?finish(s):state(s),restore,caption);
        await call.start(id!,undefined,continuous,interrupt,!!wake,background);
      }
      if(!wake){await connect();return}
      state('Opening microphone');
      if(!await indicate('local') || ended)return;
      input=new WakeInput();
      await input.open(sample=>{
        if(!ended && input && matches(sample,wake.templates,wake.sensitivity))void connect();
      },()=>state('Wake standby'),finish);
    }catch{finish('Check your saved profile and wake phrase in Settings > Voice.')}
  }
  function toggleMic(){
    if(!busy){void toggle();return}
    if(!active.current){stop();return}
    active.current.mute(!muted);setMuted(!muted);
  }
  return {typed,busy,toggle,stop,phase,message,muted,toggleMic,subtitle};
}

export function TalkSettings(){
  const [value,setValue]=useState<TalkOptions>();
  const [pending,setPending]=useState(false);
  const [message,show]=useState('');
  useEffect(()=>{
    window.maya.talk().then(setValue).catch(()=>show('Could not load Talk settings.'));
  },[]);
  async function change(key:keyof TalkOptions,enabled:boolean){
    if(!value || pending)return;
    const next={...value,[key]:enabled};
    if(!next.continuous)next.interrupt=false;
    setPending(true);
    try{setValue(await window.maya.talk(next));show('Saved on this PC.')}
    catch{show('Could not save. Please retry.')}
    finally{setPending(false)}
  }
  return <section className="live-call">
    <h3>Talk button</h3>
    {value && <fieldset className="switches" disabled={pending}>
      <label><input id="standby" type="checkbox" checked={value.wake} onChange={e=>change('wake',e.target.checked)}/> Wait for my wake phrase</label>
      <label><input id="continuous" type="checkbox" checked={value.continuous} onChange={e=>change('continuous',e.target.checked)}/> Continuous conversation</label>
      <label><input id="interrupt" type="checkbox" disabled={!value.continuous} checked={value.interrupt} onChange={e=>change('interrupt',e.target.checked)}/> Interrupt MAYA while she speaks</label>
      <label><input id="background" type="checkbox" checked={value.background} onChange={e=>change('background',e.target.checked)}/> Keep voice active when minimized</label>
      <p>{value.wake?'Talk listens locally. A match starts Live voice. False matches are possible. Wait for the tone.':'Talk connects directly to the online service and sends microphone audio immediately.'}</p>
      {value.interrupt && <p>The mic stays on during replies. Headphones reduce echo.</p>}
      {value.background && <p>Talk continues when minimized. With continuous conversation on, the mic can keep streaming through silence until stopped or disconnected, using quota. Right-click the MAYA tray icon and choose Stop voice to disconnect.</p>}
    </fieldset>}
    <p>Your active profile processes voice online. Free-tier data may be used to improve the service.</p>
    <output role="status">{message}</output>
  </section>;
}
