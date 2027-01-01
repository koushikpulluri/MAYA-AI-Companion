import {Launch} from './WhatsApp';
import {Automation,TaskDiagnostics} from './Automation';
import {audioStats,resetStats} from './diagnostics';
import {useEffect,useReducer} from 'react';
function Privacy(){
  const [busy,wait]=useState(false),[notice,say]=useState('');
  async function remove(scope:'memories'|'planner'|'all'){
    wait(true);say('');
    try{if(!await window.maya.erase(scope))say('Cancelled. No data was deleted.')}
    catch{say('Could not start cleanup. Finish setup or profile changes and retry.')}
    finally{wait(false)}
  }
  return <section className="privacy">
   <h3>Privacy and local data</h3>
   <p>API profiles, memories, Planner, wake training and reply history use Windows account encryption. Basic preferences and browser sessions use separate local storage.</p>
   <details><summary>What leaves this PC?</summary>
    <p>Talk sends microphone audio, typed prompts and relevant saved memories to the online AI service. Shared images and camera frames are sent when you enable sharing. Stop ends voice and sharing. Review Memories to change automatic saving.</p>
    <p>Research sends public search topics to Wikipedia and Crossref. WhatsApp Web uses its own online service. Named chat access can mark a message read. AI suggestions share category labels. Business replies require separate activation.</p>
   </details>
   <details><summary>Terms of use and limitations</summary>
    <p>Use only accounts and content you have permission to access. Check generated advice, recipients and tasks. Automated actions can affect files and accounts. Provider limits, data policies and fees apply. This preview has no warranty of accuracy.</p>
   </details>
   <details><summary>Delete local data</summary>
    <p>Each action opens a confirmation. Deletion is permanent and closes MAYA. Open it again to continue.</p>
    <button disabled={busy} onClick={()=>remove('memories')}>Delete memories</button>
    <button disabled={busy} onClick={()=>remove('planner')}>Clear Planner</button>
    <p>A full reset also removes API profiles, preferences, wake training, automation permission, in-app sign-ins, reply history and paused contacts. It attempts to disable launch at sign-in. It cannot remove online data, external files, clipboard history or browser extensions.</p>
    <button className="resetMaya" disabled={busy} onClick={()=>remove('all')}>Reset MAYA</button>
   </details>
   {notice&&<p role="status">{notice}</p>}
  </section>
}
function Diagnostics(){
  const [,tick]=useReducer(n=>n+1,0);
  useEffect(()=>{const timer=setInterval(tick,500);return ()=>clearInterval(timer)},[]);
  return <section><h3>Conversation diagnostics</h3>
    <p>Current app session only. No messages, recordings or keys.</p>
    <p>Connection {audioStats.connectionMs} ms · First audio after text {audioStats.firstAudioMs} ms</p>
    <p>Largest packet gap {audioStats.maxPacketGapMs} ms · Buffer {audioStats.bufferMs} ms · Empty buffers {audioStats.underruns}</p>
    <p>Texts sent {audioStats.submissions} · Completed turns {audioStats.completed} · Interruptions {audioStats.interruptions}</p>
    <p>Recovery attempts {audioStats.reconnects} · Failures {audioStats.failures} · Last socket close {audioStats.lastCloseCode||'none'}</p>
    <button onClick={()=>{resetStats();tick()}}>Reset counters</button>
  </section>
}
import {TalkSettings} from './Voice';
import {WakeSettings} from './WakeSettings';
import {VoicePicker} from './VoicePicker';
import { Speaker } from './Speaker';
import { Microphone } from './Microphone';
import { Profiles, useProfiles } from './Profiles';
import { useState } from 'react';
import { ThemePicker, type Theme } from './ThemePicker';

const groups = {
  General: [
    ['General','Theme','System follows your Windows app colors. Changes save on this computer.'],
    ['Keyboard shortcuts','Esc','Close the open panel with Escape. Custom shortcuts are planned.']
  ],
  Character: [],
  Voice: [
  ],
  System: [
    ['Memory management','Local','Open Memories to choose manual, review or automatic voice memory. Choose Automatic for personalized Talk sessions.'],
    ['Screen & camera','Share Screen','Choose a display, window, region or camera from Share Screen. For background screen sharing, enable background voice first and select When minimized for that share.'],
    ['Computer automation','Desktop','Open Automation to enable voice control.'],
    ['Privacy & security','Session controls','Share only content you want the online service to see. Stop sharing ends visual input. Stop ends both Talk and sharing. Camera always stops when minimized.'],
  ],
  Automation: [],
  About: [['About MAYA','8.7.1','Windows desktop beta - 0.8.7-beta.2']]
} as const;
type Group = keyof typeof groups;
const names = Object.keys(groups) as Group[];

function Check() {
  const [message,setMessage] = useState('');
  const [pending,setPending] = useState(false);
  async function check() {
    setPending(true);
    try {
      const reply = await Promise.race([window.maya.check(), new Promise(resolve=>setTimeout(resolve,4000))]);
      if(reply!=='ready') throw new Error();
      setMessage('Check passed. The desktop app responded.');
    } catch { setMessage('No response. Close MAYA and reopen it.'); }
    finally { setPending(false); }
  }
  return <><button id="check" className="primary" disabled={pending} onClick={check}>Run window check</button>
    <output aria-live="polite">{message}</output></>;
}

export function Settings({replay,resetBar,talking,character,theme,choose,error,voiceShortcut,onMic,onPlaying,preview,blocked,onPreview}:{replay:()=>void;resetBar:()=>void;talking:boolean;character:React.ReactNode;preview:boolean;blocked:boolean;onPreview:(v:boolean)=>void;voiceShortcut:boolean;onPlaying:(v:boolean)=>void;onMic:(s:string)=>void;theme:Theme;choose:(value:Theme)=>void;error:string}) {
  const account=useProfiles();
  const [group,setGroup] = useState<Group>(voiceShortcut?'Voice':'General');
  const [training,setTraining]=useState(false);
  const trainer=<WakeSettings blocked={blocked||preview} active={setTraining} onMic={onMic}/>;
  const picker=<VoicePicker account={account} blocked={blocked} onPreview={onPreview}/>;
  return <>
    <nav className="tabs" aria-label="Settings sections">{names.map(n=>
      <button key={n} aria-pressed={group===n} onClick={()=>setGroup(n)}>{n}</button>)}</nav>
    <select aria-label="Settings section" value={group} onChange={e=>setGroup(e.target.value as Group)}>
      {names.map(n=><option key={n}>{n}</option>)}</select>
    <div key={group} className="scroll" tabIndex={0}>
      {group==='General'&&<><section className="layoutActions"><button onClick={replay}>Replay app tour</button><button onClick={resetBar}>Reset message bar</button></section><Launch/></>}
      {group==='System'&&<Privacy/>}
      {group==='Character' && character}
      {group==='Voice' && talking && <section><h3>Conversation active</h3><p>Talk stays on while you browse. End Talk before testing audio or changing the active voice or profile.</p></section>}
      {group==='Voice' && !talking && <>
        {!voiceShortcut && <TalkSettings/>}
        {!voiceShortcut && trainer}
        <fieldset disabled={training} className="local-tools">
        {!voiceShortcut && picker}
        <fieldset className="local-tools" disabled={preview}>
          <Microphone onMic={onMic}/><Speaker onPlaying={onPlaying}/>
        </fieldset>
        {voiceShortcut && picker}
        <fieldset className="local-tools" disabled={preview}><Profiles account={account}/></fieldset>
        </fieldset>
        {voiceShortcut && <TalkSettings/>}
        {voiceShortcut && trainer}
      </>}
      {groups[group].map(([name,value,detail])=><section key={name}>
        <div className="row"><h3>{name}</h3><small>{value}</small></div><p>{detail}</p>
        {name==='General' && <><ThemePicker theme={theme} choose={choose}/>{error && <output role="alert">{error}</output>}</>}

      </section>)}
      {group==='System' && <><Diagnostics/><TaskDiagnostics/></>}
      {group==='Automation' && <Automation/>}
      {group==='About' && <Check/>}
    </div>
  </>;
}
