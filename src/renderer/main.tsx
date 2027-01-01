import {Tour,useComposer} from './DesktopTools';
import {Companion} from './Companion';
import {Float,TaskReview,task,useWorking,type AutoBridge} from './Automation';
import {Memories} from './Memories';
import {VideoAvatar} from './VideoAvatar';
import {motionFor} from './motion';
import {useAvatar,Character} from './Avatar';
import {useTalk} from './Voice';
import type {LiveBridge} from './exchange';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Settings } from './Settings';
import { Icon } from './Icon';
import { ThemePicker, type Theme } from './ThemePicker';
import {Profiles,useProfiles} from './Profiles';
import type {Action,Snapshot} from '../desktop/profiles.cjs';
import './shell.css';
import {useScreen} from './Screen';

import {WhatsApp,type Extras} from './WhatsApp';
import {Planner,usePlanner} from './Planner';
import {Captions} from './Captions';
declare global {
  interface Window { maya: {erase:(scope:import('../desktop/privacy.cjs').Scope)=>Promise<boolean>} & Extras & import("./Planner").PlannerBridge & AutoBridge & LiveBridge & { memoryNote(cb:(s:string)=>void):()=>void; memories(action:import("../desktop/conversation.cjs").Request):Promise<import("../desktop/conversation.cjs").Snapshot>; avatar():Promise<import("../desktop/avatar.cjs").Selection>; avatar(value:import("../desktop/avatar.cjs").Selection):Promise<void>; microphone(enabled:boolean):Promise<boolean>; profiles(a:Action):Promise<Snapshot>; check(): Promise<string>; theme(value?:Theme): Promise<Theme> } }
}
type Panel = 'WhatsApp' | 'Planner' | 'Memories' | 'Share Screen' | 'Settings';
function Setup(){
  const account=useProfiles();
  const [next,advance]=useState(false);
  const [intro,update]=useState({name:'',avatar:'video',voice:'Default',natural:false});
  useEffect(()=>{
    document.title='Set up MAYA';
    if(account.state && !account.state.first && !account.error){
      try{localStorage.setItem('maya.tour','pending')}catch{}
      window.close();
    }
  },[account.state,account.error]);
  return <div className="welcome">
    <div className="brand"><img src="./avatar1.png" width="30" height="30" alt=""/>MAYA</div>
    {!next?<form className="intro" onSubmit={e=>{e.preventDefault();advance(true)}}>
      <h1>Make MAYA yours</h1>
      <label>What should I call you?<input placeholder="Name (optional)" maxLength={40} value={intro.name}
        pattern="[\p{L}\p{M} '\-’]+" title="Use letters, spaces, apostrophes or hyphens" onChange={e=>update({...intro,name:e.target.value})}/></label>
      <div className="row" role="group" aria-label="Character">{['video','video2'].map((avatar,i)=>
        <button type="button" key={avatar} aria-pressed={avatar===intro.avatar} onClick={()=>update({...intro,avatar})}>Avatar {i+1}</button>)}</div>
      <label>Voice<select value={intro.voice} onChange={e=>update({...intro,voice:e.target.value})}>
        {['Default','Leda','Zephyr','Aoede','Callirrhoe','Vindemiatrix','Sulafat'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label className="remember"><input type="checkbox" checked={intro.natural} onChange={e=>update({...intro,natural:e.target.checked})}/>Remember details from conversations</label>
      <p>Your name is saved in Memories on this PC. Automatic memory can share relevant details with the voice service. You can edit or delete them anytime.</p>
      <p>Mic, camera and screen sharing stay off until you start them.</p>
      <button className="primary" id="setup-next">Continue</button>
    </form>:<>
      <button disabled={account.pending} onClick={()=>advance(false)}>← Back</button>
      <h1>Connect your voice</h1>
      <p>Use your API key or start offline and connect later in Settings.</p>
      <Profiles account={{...account,run:a=>account.run(a.op==='add'||a.op==='offline'?{...a,intro}:a)}}/>
    </>}
  </div>;
}

function Desktop() {
  const [panel,setPanel] = useState<Panel | null>(null);
  const [waCommand,dispatchWA]=useState<import('./WhatsApp').Command>();
  const [waRunning,runningWA]=useState('');
  useEffect(()=>window.maya.onDesk?.(command=>{
    if(command.op==='refresh'){
     void window.maya.desk({op:'status'}).then(s=>runningWA(s.mode==='Busy'||s.mode==='Always Active'?s.mode:'')).catch(()=>runningWA(''));return;
    }
    if(command.op==='stop'){runningWA('');dispatchWA(command);return}
    setPanel('WhatsApp');dispatchWA(command);
  }),[]);
  const [selection,pick]=useState('');
  useEffect(()=>window.maya.onWhatsApp?.((_state,text)=>{
    if(text){pick(text);setPanel('WhatsApp')}
  }),[]);
  useEffect(()=>{if(panel!=='WhatsApp')pick('')},[panel]);
  const agenda=usePlanner(()=>setPanel('Planner'));
  const [voiceShortcut,setVoiceShortcut]=useState(false);
  const [preview,setPreview]=useState(false);
  const [playing,setPlaying]=useState(false);
  const [mic,setMic]=useState('Mic off');
  const [zoom,setZoom] = useState(100);
  const avatar=useAvatar(()=>setZoom(100));
  const [draft,setDraft] = useState('');
  const [sending,setSending]=useState(false);
  const [feedback,hint]=useState('');
  const sendingNow=useRef(false);
  const [notice,setNotice] = useState('');
  const [welcome,greet]=useState('');
  useEffect(()=>{
    let active=true;
    if(!panel)window.maya.memories({op:'list'}).then(r=>{
      if(!active)return;
      const name=r.items.map(x=>x.text.match(/^(?:my name is |name: *)([^.!?]{1,48})[.!]?$/i)?.[1]).find(Boolean);
      greet(name?'Welcome back, '+name:'');
    }).catch(()=>{});
    return ()=>{active=false};
  },[panel]);
  const [memoryNote,setMemoryNote]=useState('');
  const [revision,refresh]=useState(0);
  useEffect(()=>window.maya.memoryNote(note=>{setMemoryNote(note);refresh(n=>n+1)}),[]);
  useEffect(()=>{if(panel==='Memories')setMemoryNote('')},[panel]);
  const talk=useTalk(setMic,setNotice,text=>{setDraft(old=>old||text);hint('Reply interrupted. Check your message and retry.')});
  const working=useWorking();
  const [suspended,suspend]=useState(false);
  const share=useScreen(talk,panel==='Share Screen',notice,()=>setPanel(null),()=>setPanel('Share Screen'));
  const backToFloat=useRef(false);
  function screenToggle(fromFloat=false){
    void share.toggle(()=>{
      if(fromFloat){backToFloat.current=true;void task('float')}
      setPanel('Share Screen');
    });
  }
  useEffect(()=>{
    if(panel!=='Share Screen'&&backToFloat.current){backToFloat.current=false;void task('ensureFloat')}
  },[panel]);
  const phase=working&&talk.phase!=='Speaking'?'Working':talk.phase;
  useEffect(()=>{
    if(window.maya.auto)void window.maya.auto({op:'companionState',value:{phase,due:agenda.due,sharing:share.active||share.state==='opening',caption:talk.subtitle,second:avatar.model==='video2',busy:talk.busy,muted:talk.muted}});
  },[phase,talk.subtitle,talk.busy,talk.muted,avatar.model,share.active,share.state,agenda.due]);
  const control=useRef<(op:string)=>void>(()=>{});
  control.current=op=>{

    if(op==='planner')setPanel('Planner');
    if(op==='picker')setPanel('Share Screen');
    if(op==='screen')screenToggle(true);
    if(op==='mic')talk.toggleMic();
    if(op==='talk')void talk.toggle();
    if(op==='stop')stop();
  };
  useEffect(()=>window.maya.listen?.((id,event)=>{if(id==='animation')suspend(String(event.kind)==='pause');if(id==='companion')control.current(String(event.kind))}),[]);
  const bar=useComposer(share.active);
  const [tour,touring]=useState(()=>{try{return localStorage.getItem('maya.tour')==='pending'}catch{return false}});
  function finishTour(){
    try{localStorage.removeItem('maya.tour')}catch{}
    touring(false);
    input.current?.focus();
  }
  const [theme,setTheme] = useState<Theme>('system');
  const [error,setError] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(()=>{
    return window.maya.halt(()=>{
      setPanel(null);setNotice('Voice stopped');setMic('Mic off');
    });
  },[]);
  useEffect(()=>{
    window.maya.theme().then(setTheme).catch(()=>setError('Could not load theme.'));
  },[]);
  async function choose(value:Theme) {
    try { setTheme(await window.maya.theme(value)); setError(''); }
    catch { setError('Could not save theme. Select it again to retry.'); }
  }
  function dismiss(){
    if(panel){ setPanel(null); opener.current?.focus(); }
  }
  useEffect(()=>{
    if(panel) closeButton.current?.focus();
  },[panel]);
  function stop() {void task("stop");void window.maya.desk?.({op:'stop'});
    share.stop();talk.stop();
    dismiss();
    setNotice(talk.busy?'Voice stopped':preview?'Preview stopped':playing?'Audio tests stopped':mic==='Mic off'?'No active sessions':'Mic test stopped');
  }
  async function sendDraft(){
    const text=draft.trim();
    if(sendingNow.current||!text)return;
    sendingNow.current=true;setSending(true);hint('');setDraft('');
    input.current?.focus();
    try{
      if(window.maya.desk&&/whats\s*app|వాట్సాప్|వాట్సప్|automatic replies|ee message/i.test(text)){
        const result=await window.maya.desk({op:'command',text});
        if(result){hint(result);return}
      }
      if(window.maya.auto&&(await window.maya.auto({op:'state'})).c.enabled){
        const local=await window.maya.auto({op:'text',value:text});
        if(local.handled){hint(local.error||'Local request received');if(local.error)setDraft(text);return}
      }
      if(await talk.message(text))hint('Message accepted');
      else {setDraft(current=>current||text);hint('Not sent. Press Send to retry.')}
    }catch{setDraft(current=>current||text);hint('Could not send. Press Send to retry.')}
    finally{sendingNow.current=false;setSending(false)}
  }
  const micLabel=!talk.busy||talk.typed?'Mic off':talk.muted?'Unmute mic':talk.phase==='Wake standby'?'Stop wake listening':'Mute mic';
  function adjust(by:number) {
    setZoom(previous=>Math.max(100,Math.min(160,previous+by)));
  }
  return <div onKeyDown={e=>{if(e.key==='Escape' && !e.nativeEvent.isComposing){if(tour)return;if(panel)dismiss();else if(talk.busy)talk.stop();}}}>
    <header><div className="brand"><img src="./avatar1.png" width="30" height="30" alt=""/>MAYA</div>
      <nav aria-label="Main">{(['Memories','Share Screen','Settings','Planner','WhatsApp'] as const).map((name,i)=>
        <button key={name} aria-label={i===1&&share.active?'Stop sharing':name} title={i===1?share.active?'Stop sharing':share.remembered?'Reconnect screen and desktop tasks':name:name} aria-expanded={panel===name} aria-controls="drawer"
          onClick={e=>{opener.current=e.currentTarget;if(i===1&&panel!==name){screenToggle();return} setVoiceShortcut(false);  setPanel(panel===name?null:name);}}>
          <Icon name={(['memories','screen','settings','planner','whatsapp'] as const)[i]!}/><span>{i===1&&share.active?'Stop sharing':name}</span>
        </button>)}</nav>
    </header>
    <main inert={!!panel}>
      <div className="portrait" onWheel={e=>adjust(e.deltaY<0?10:-10)}>
        {avatar.model&&<VideoAvatar suspended={suspended} key={avatar.model} second={avatar.model==='video2'} zoom={zoom} motion={motionFor(phase,working)}/>}
      </div>
      <div className="themes"><ThemePicker theme={theme} choose={choose}/>
        {error && <output role="alert">{error}</output>}</div>
      <button id="talk" className="talkButton" aria-pressed={talk.busy} aria-label={talk.busy?'End conversation':'Talk'} title={talk.busy?'End conversation':'Talk'} onClick={()=>void talk.toggle()}><Icon name={talk.busy?'stop':'voice'}/>{talk.busy?'End':'Talk'}</button>
      <div className="composer glass" ref={bar.ref}>
        <button className="barGrip" aria-label="Move message bar" title="Drag to move · Arrow keys to adjust · Home to reset" {...bar.handle(false)}>
          <svg viewBox="0 0 16 24" aria-hidden="true">{[4,12,20].flatMap(y=>[5,11].map(x=><circle key={x+'-'+y} cx={x} cy={y} r="1.6" fill="currentColor"/>))}</svg>
        </button>
        <input ref={input} aria-label="Message draft" placeholder="Type a message to MAYA…"
          autoComplete="off" spellCheck={false} value={draft} maxLength={2000}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();if(!e.repeat)void sendDraft()}}}
          onChange={e=>{hint('');setDraft(e.target.value)}}/>
        {draft && <button aria-label="Clear draft" title="Clear draft" onClick={()=>{setDraft('');input.current?.focus();}}><Icon name="close"/></button>}
        <button disabled={sending||!draft.trim()} aria-label="Send" title="Send (Enter)" onClick={()=>void sendDraft()}><Icon name="send"/></button>
        <button className="barResize" aria-label="Resize message bar" title="Drag to resize · Left or right arrow · Home to reset" {...bar.handle(true)}/>
        <small role="status">{sending?'Sending…':talk.phase==='Reconnecting'?'Reconnecting…':feedback}</small>
      </div>
      {talk.subtitle&&<Captions text={talk.subtitle}/>}
      <div className="status">
        <button className="micSwitch" disabled={talk.typed} onClick={talk.toggleMic}
          title={!talk.busy?'Start microphone':talk.typed?'Microphone off during typed reply':micLabel}
          data-muted={talk.muted}>
          <Icon name={micLabel==='Mic off'||talk.muted?'mute':'mic'}/>{micLabel}
        </button>
        <output role="status" className={talk.busy?'talking':''}>{avatar.message||notice||welcome}{memoryNote&&<small style={{display:'block'}}>Memories · {memoryNote}</small>}</output></div>
      {share.active&&<aside className="sharingBar"><strong>{share.label}</strong>{share.controls}</aside>}
      <div className="camera">
        <div className="tools">
          <button aria-label="Zoom out" disabled={zoom===100} onClick={()=>adjust(-10)}><Icon name="minus"/></button>
          <output>{zoom}%</output>
          <button aria-label="Zoom in" disabled={zoom===160} onClick={()=>adjust(10)}><Icon name="plus"/></button>
          <button aria-label="Reset view" title="Reset view" onClick={()=>{setZoom(100)}}><Icon name="reset"/></button>
          <Float/>
        </div>

      </div>
    </main>
    {waRunning&&<button className="waRunning" onClick={()=>void window.maya.desk({op:'stop'})}>Stop WhatsApp · {waRunning}</button>}
    {agenda.due>0&&panel!=='Planner'&&<button role="alert" className="planAlert" onClick={()=>setPanel('Planner')}>Planner · {agenda.due} due · Review</button>}
    {panel && <div className="shade" onClick={dismiss} aria-hidden="true"/>}
    <dialog className={panel==='Share Screen'?'picker':undefined} id="drawer" open={!!panel} aria-labelledby="panel-title">
      <div className="row heading"><h2 id="panel-title">{panel}</h2>
        <button ref={closeButton} aria-label="Close panel" onClick={dismiss}><Icon name="close"/></button>
      </div>
      {panel==='Settings' && <Settings replay={()=>{dismiss();touring(true)}} resetBar={()=>{bar.reset();dismiss()}} talking={talk.busy} character={<Character avatar={avatar}/>} onPreview={setPreview} preview={preview} blocked={playing || mic!=='Mic off'} onPlaying={setPlaying} onMic={setMic} voiceShortcut={voiceShortcut} theme={theme} choose={choose} error={error}/>}
      {panel==='WhatsApp'&&<WhatsApp action={waCommand} handled={()=>dispatchWA(undefined)} shared={share.active} selection={selection} clear={()=>pick('')}/>}
      {panel==='Planner'&&<Planner agenda={agenda} ask={talk.message}/>}
      {panel==='Memories' && <Memories revision={revision}/>}
      {panel==='Share Screen' && share.panel}
      {panel!=='Share Screen'&&<footer>{share.active?<button className="endShare" onClick={()=>share.stop()}>Stop sharing</button>:talk.busy?('Talk · '+talk.phase+' · '+mic):preview?'Voice preview':playing?(mic==='Mic off'?'Speaker test':mic+' + speaker test'):mic==='Mic off'?'MAYA 8.7.1 Beta':mic}<button onClick={stop}><Icon name="stop"/>Stop</button></footer>}
    </dialog>{tour&&<Tour finish={finishTour}/>}<TaskReview interactive={talk.busy||panel==='Settings'}/>
  </div>;
}
createRoot(document.getElementById('root')!).render(location.hash==='#companion'?<Companion/>:location.hash==='#setup'?<Setup/>:<Desktop/>);
