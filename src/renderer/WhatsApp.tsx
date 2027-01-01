import {useState,useEffect,useRef} from 'react';
import type {WaState,WaRequest} from '../desktop/whatsapp.cjs';
import {reviewChat,commandFor,draftFor,signature} from '../desktop/review.cjs';
import type {DeskState,DeskAction,Mode} from '../desktop/messageDesk.cjs';
export type Command=NonNullable<ReturnType<typeof commandFor>>|{op:'refresh'|'stop'};
import './whatsapp.css';
export type Extras={
 desk(a:DeskAction):Promise<DeskState>;
 desk(a:{op:'command';text:string}|{op:'suggest';text:string;style:string}):Promise<string>;
 onDesk(cb:(action:Command)=>void):()=>void;
 startup(value?:boolean):Promise<boolean>;
 whatsapp(a:WaRequest):Promise<WaState>;
 onWhatsApp(cb:(s:WaState,text?:string)=>void):()=>void;
};
export function Launch(){
 const [enabled,set]=useState(false),[busy,wait]=useState(true),[error,report]=useState('');
 async function change(value?:boolean){
  wait(true);report('');
  try{
   const state=await window.maya.startup(value);
   set(state);
   if(value!==undefined&&value!==state)report('Windows did not apply this change.');
  }catch{report('Could not access Windows Task Scheduler. Check its permissions and try again.')}
  finally{wait(false)}
 }
 useEffect(()=>{void change()},[]);
 return <section className="launch">
  <button role="switch" aria-checked={enabled} disabled={busy} onClick={()=>void change(!enabled)}>
   <strong>Launch MAYA at sign-in and unlock</strong><span>{busy?'…':enabled?'On':'Off'}</span>
  </button>
  <p>Opens one copy for your Windows account. Turn off to remove the launch task.</p>
  {error&&<p role="alert">{error}</p>}
 </section>
}
const checks=[
 'Linking gives WhatsApp Web access to my chats on this PC until I sign out.',
 'WhatsApp receives my login and chat traffic. MAYA reviews only the text I select or paste, on this PC.',
 'I have permission to review the messages I select. I will avoid private codes and stop screen sharing first.',
 'Language, tone and urgency are estimates. I will check the original before acting.',
 'I authorize local message review. Personal replies require manual sending. Business automation requires separate activation.'
];
export function WhatsApp({action,handled,shared,selection,clear}:{action?:Command;handled:()=>void;shared:boolean;selection:string;clear:()=>void}){
 const [info,set]=useState<WaState>(),[error,report]=useState(''),[busy,wait]=useState(false);
 const [accepted,check]=useState(checks.map(()=>false));
 const [contact,name]=useState(''),[body,write]=useState(''),[confirm,ask]=useState(false);
 function reset(){verify('');clear();write('');name('')}
 async function command(a:WaRequest){
  wait(true);report('');
  try{
   const s=await window.maya.whatsapp(a);set(s);
   if(!s.allowed){reset();check(checks.map(()=>false))}
   ask(false);
  }catch{report(a.op==='disconnect'?'Could not verify removal. Unlink this device on your phone.':'Could not complete this step. Check WhatsApp Web and try again.')}
  finally{wait(false)}
 }
 useEffect(()=>{
  void command({op:'status'});
  return window.maya.onWhatsApp?.((s,text)=>{set(s);if(text)name('')});
 },[]);
 useEffect(()=>{if(selection){verify('');write(selection);name('');clear()}},[selection]);
 const [verified,verify]=useState('');
 const r=reviewChat(body,contact,!!verified);
 const lookupId=useRef(0);
 const [searching,search]=useState(false);
 const [pending,promptFor]=useState<{name:string;reply:boolean}>();
 const [prepared,prepare]=useState('');
 useEffect(()=>{if(shared){search(false);prepare('');promptFor(undefined)}},[shared]);
 function cancelSearch(){
  lookupId.current++;search(false);promptFor(undefined);prepare('');
  void window.maya.whatsapp({op:'cancelLookup'}).catch(()=>{});
 }
 useEffect(()=>()=>{lookupId.current++;void window.maya.whatsapp({op:'cancelLookup'}).catch(()=>{})},[shared]);
 async function findChat(nameText:string,reply:boolean){
  const id=++lookupId.current;
  generation.current++;search(true);promptFor(undefined);prepare('');edit('');compose(false);reset();report('');
  try{
   const result=await window.maya.whatsapp({op:'lookup',name:nameText,reply});
   if(id!==lookupId.current)return;
   if(result.issue){report(result.issue);return}
   if(!reply){say('Opened '+nameText+'.');return}
   if(!result.line){report('No verified incoming text.');return}
   verify(nameText);name(nameText);write(result.line);prepare(nameText);
  }catch{if(id===lookupId.current)report('Check WhatsApp access and stop screen sharing before retrying.')}
  finally{if(id===lookupId.current)search(false)}
 }
 const opened=info?.state==='open';
 const [desk,display]=useState<DeskState>();
 const [draft,edit]=useState(''),[style,choose]=useState('Auto'),[message,say]=useState('');
 const [history,show]=useState(false),[remove,removeAsk]=useState(false);
 const [mode,propose]=useState<Mode>(),[minutes,setMinutes]=useState(60);
 const [reminder,remind]=useState(false),[due,when]=useState('');
 const [custom,compose]=useState(false);
 async function update(a:DeskAction){
  try{
   const next=await window.maya.desk(a);display(next);report(next.problem);
   if(next.mode==='Off'){edit('');compose(false);remind(false);propose(undefined);window.speechSynthesis?.cancel()}
   return true;
  }catch{report('Could not apply this action. Check secure storage, duplicate drafts or Business configuration.');return false}
 }
 useEffect(()=>{
  if(info?.allowed)void update({op:'status'});
  else display(undefined);
  return window.maya.onDesk?.(a=>{if(info?.allowed&&['refresh','stop'].includes(a.op))void update({op:'status'})});
 },[info?.allowed]);
 const generation=useRef(0);
 useEffect(()=>()=>{generation.current++},[body,contact,shared,desk?.mode,style,draft]);
 useEffect(()=>{edit('');say('');compose(false);remind(false);when('');choose('Auto');return ()=>window.speechSynthesis?.cancel()},[body,contact,shared]);
 useEffect(()=>{
  if(prepared&&contact===prepared&&body&&!shared){
   prepare('');
   if(!r||r.hold){say('Review this message manually.');return}
   const line=draftFor(r);edit(line);say('Verified '+prepared+'. Review the draft before sending.');
  }
 },[prepared,body,contact,shared]);
 function generate(tone=style){
  if(!r||r.hold||desk?.mode==='Off'){say('Select a non-sensitive incoming message first.');return}
  const line=draftFor(r,tone==='Auto'?r.style:tone);
  edit(line);compose(false);say(line?'Check the draft before copying.':'Choose an incoming message.');
 }
 function requestMode(m:Mode){
  say('');propose(undefined);
  if(m==='Off'||m==='Assistant')void update({op:'mode',mode:m});
  else propose(m);
 }
 useEffect(()=>{
  if(!action||!info)return;
  if(!info.allowed){handled();return}
  if(!desk)return;
  handled();
  if(searching||pending)cancelSearch();
  if(action.op==='stop'){propose(undefined);edit('');reset();return}
  if(shared){say('Stop screen sharing first.');return}
  if(action.op==='lookup'&&'name' in action&&action.name&&typeof action.reply==='boolean'){
   if(!info.named){reset();edit('');promptFor({name:action.name,reply:action.reply});return}
   void findChat(action.name,action.reply);return;
  }
  if(action.op==='help'){edit('');compose(false);say('Try “Open Alex Quinn on WhatsApp and reply” using the exact saved name.');return}
  if(action.op==='history'){show(true);return}
  if(action.op==='busy'||action.op==='always'){requestMode(action.op==='busy'?'Busy':'Always Active');return}
  if(action.op==='compose'&&'body' in action&&action.body&&action.recipient){
   edit('');compose(false);remind(false);
   if(reviewChat(action.body)?.hold||action.recipient.length>100||action.body.length>1400){say('Private or sensitive message. Write it directly in WhatsApp.');return}
   compose(true);edit(action.body);say('For '+action.recipient+'. Verify the chat before pasting.');return
  }
  if(action.op==='draft'){generate();return}
  if(action.op==='reminder'&&r&&!r.hold){remind(true);return}
  if(action.op==='read'&&r&&!r.hold){
   const local=window.speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith(r.language.startsWith('Telugu')?'te':'en'));
   if(!local){say('No local voice available for this language.');return}
   const line=new SpeechSynthesisUtterance(r.summary);line.voice=local;window.speechSynthesis.speak(line);return;
  }
  say(action.op==='summary'&&r?'Selected message only · '+(r.urgent?'Urgent':r.task?'Action requested':'Routine'):'Select a message or paste a conversation first.');
 },[action,info?.allowed,desk?.mode]);
 const [recipient,to]=useState('');
 useEffect(()=>{if(action?.op==='compose'&&'recipient' in action&&!reviewChat(action.body||'')?.hold)to(action.recipient||'')},[action]);
 const signed=draft.trim()+'\n\n'+signature;
 async function copy(){
  if(!draft.trim()||reviewChat(draft)?.hold)return;
  try{
   await navigator.clipboard.writeText(signed);
   const saved=await update({op:'copied',recipient:custom?recipient:r?.sender||'Unknown sender',body:signed});
   say(saved?'Copied. Open the correct chat, paste and press Send.':'Copied, but no new history entry was saved.');
  }catch{say('Clipboard unavailable. Select and copy the draft manually.')}
 }
 async function ai(){
  if(!r||r.hold)return;
  wait(true);
  const id=++generation.current;
  try{const response=await window.maya.desk({op:'suggest',text:body,style:style==='Auto'?r.style:style});if(id!==generation.current)return;edit(response);compose(false);say('AI suggestion. Verify before sharing.')}
  catch{if(id!==generation.current)return;generate();say('Online suggestion unavailable. Local draft shown.')}
  finally{wait(false)}
 }
 return <div className="scroll wa">
 {error&&<p role="alert">{error}</p>}
 {!info?<p>Checking connection…</p>:!info.allowed?<section>
 <h3>Link WhatsApp Web</h3>
 <p>Optional. Review your selection locally. You can disconnect at any time.</p>
 {checks.map((line,i)=><label key={line}><input type="checkbox" checked={accepted[i]} onChange={()=>check(accepted.map((v,j)=>i===j?!v:v))}/>{line}</label>)}
 <button className="primary" disabled={busy||!accepted.every(Boolean)} onClick={()=>void command({op:'consent',checks:accepted})}>Agree and open WhatsApp</button>
 </section>:<>
 <section>
 <label><input type="checkbox" checked={!!info.named} disabled={busy||shared} onChange={async e=>{
  const enabled=e.target.checked;
  if(!enabled)cancelSearch();
  try{const next=await window.maya.whatsapp({op:'named',enabled});set(next);if(next.named&&pending)void findChat(pending.name,pending.reply)}
  catch{report('Could not save chat access.')}
 }}/>Allow MAYA to open a chat by name and read its latest visible incoming text when I ask. Opening may mark it read.</label>
 {pending&&<p>Enable above to look up {pending.name}. <button onClick={cancelSearch}>Cancel</button></p>}
 {searching&&<p role="status">Checking WhatsApp… <button onClick={cancelSearch}>Cancel</button></p>}
 <h3>{info.state==='unsupported'?'Use your regular browser':info.state==='failed'?'Could not load WhatsApp':info.state==='loading'?'Connecting…':opened?'WhatsApp Web open':'WhatsApp Web closed'}</h3>
 <p>{info.state==='unsupported'?'WhatsApp rejected the built-in browser. Open the official site below and link your phone there.':info.linked?'Sign-in previously confirmed by you. Check WhatsApp Web for the current status.':'On your phone, choose Linked devices → Link a device and scan the QR code. Confirm once you see your chats.'}</p>
 <div className="planActions">
 <button disabled={busy} className="primary" onClick={()=>void command({op:'open'})}>{opened?'Show chats':info.state==='unsupported'?'Retry in MAYA':'Open WhatsApp'}</button>
 {opened&&!info.linked&&<button disabled={busy} onClick={()=>void command({op:'confirm'})}>I see my chats</button>}
 <button disabled={busy} onClick={()=>void command({op:'browser'})}>Open in default browser</button>
 <button onClick={()=>ask(!confirm)}>Disconnect</button></div>
 <p>The default browser uses its own login. Reopen it there for the same chats. Disconnect only clears the in-app session.</p>
 {confirm&&<><p>Log out in WhatsApp Web or unlink on your phone. This button clears this PC’s WhatsApp session and reply history and resets consent.</p>
 <button disabled={busy} onClick={()=>void command({op:'disconnect'})}>Clear local session</button></>}
 </section>
 {desk&&<section>
 <h3>Replies · {desk.mode}</h3>
 <div className="planActions">{(['Off','Assistant','Busy','Always Active'] as Mode[]).map(m=><button key={m} aria-pressed={desk.mode===m} onClick={()=>requestMode(m)}>{m}</button>)}</div>
 <p>Personal account · Copy a draft and send it yourself. Automatic replies require a separate Business connection.</p>
 {desk.until>0&&<p>Busy until {new Date(desk.until).toLocaleTimeString()}</p>}
 {mode&&<article>{desk.configured?<><p>Business number only. Send signed acknowledgements to eligible incoming chats while MAYA is open. Provider charges may apply. Confirm you have permission and a staffed support channel.</p>
 {mode==='Busy'&&<label>Minutes<input type="number" min={1} max={1440} value={minutes} onChange={e=>setMinutes(+e.target.value)}/></label>}
 <button className="primary" onClick={async()=>{if(await update({op:'mode',mode,minutes,confirm:true}))propose(undefined)}}>Enable {mode}</button></>:<p>Business API not configured. No auto-replies can be sent. See docs/WHATSAPP.md.</p>}
 <button onClick={()=>propose(undefined)}>Cancel</button></article>}
 <button onClick={()=>show(!history)}>{history?'Hide history':'Reply history'}</button>
 {history&&!shared&&<><p>Last 100 copies and Business events, encrypted on this PC. Copied does not mean sent. {desk.paused} paused.</p>
 {desk.history.map((h,i)=><article key={i}><strong>{h.recipient} · {h.status}</strong><p>{h.body}</p><p>{new Date(h.time).toLocaleString()}</p>
 {h.status!=='Copied draft'&&<button onClick={()=>void update({op:'takeover',recipient:h.recipient})}>Take over this chat</button>}</article>)}
 {remove?<><button onClick={()=>{void update({op:'clear'});removeAsk(false)}}>Confirm deletion</button><button onClick={()=>removeAsk(false)}>Keep</button></>:<button onClick={()=>removeAsk(true)}>Delete history</button>}</>}
 </section>}
 {message&&<p role="status">{message}</p>}
 {shared?<p>Stop screen sharing to review messages.</p>:!searching&&!pending&&desk&&desk.mode!=='Off'&&<section>
 <h3>Review a message</h3>
 <p>Select text in WhatsApp Web and right-click → Review selection in MAYA. Or paste a conversation below, latest message last.</p>
 <input aria-label="Sender" value={contact} onChange={e=>{verify('');name(e.target.value)}} placeholder="Sender if missing (optional)" maxLength={60}/>
 <textarea rows={4} value={body} onChange={e=>{verify('');write(e.target.value)}} maxLength={6000} aria-label="Message text" placeholder="Rahul: Repu 10 AM meeting ki vastava?"/>
 {r&&!r.hold&&!custom&&<><div className="replyStyles" role="group" aria-label="Reply style"><strong>Reply style</strong>
 {['Auto','Professional','Neutral','Casual','Warm'].map(s=><button key={s} aria-pressed={style===s} onClick={()=>{choose(s);generate(s)}}>{s}</button>)}</div>
 <div className="planActions"><button className="primary" onClick={()=>generate()}>Draft reply</button><button disabled={busy} onClick={()=>void ai()}>AI suggestion</button><button onClick={()=>remind(!reminder)}>Reminder</button></div>
 <p>AI suggestion shares category, language, tone and request type only. Names and chat text stay local.</p>
 {reminder&&<><label>Reminder time<input type="datetime-local" value={due} onChange={e=>when(e.target.value)}/></label>
 <button disabled={!due} onClick={async()=>{const result=await window.maya.planner({op:'add',kind:'reminder',text:r.summary.slice(0,300),when:due});say(result.error||'Reminder saved in Planner.');if(!result.error)remind(false)}}>Save reminder</button></>}
 </>}
 {r?.hold&&<p>Review this manually. No suggested reply.</p>}
 {(draft||custom)&&<article><strong>{custom?'For '+recipient:'Draft for '+r?.sender}</strong>
 <textarea aria-label="Reply draft" rows={4} value={draft} maxLength={1400} onChange={e=>edit(e.target.value)}/>
 <p>{signature}</p><button className="primary" disabled={!draft.trim()||reviewChat(draft)?.hold} onClick={()=>void copy()}>Copy signed draft</button>
 <button onClick={()=>{edit('');compose(false)}}>Discard</button></article>}
 {r&&!custom&&<><button onClick={reset}>Clear text</button>
 <article><h3>{r.sender}</h3>
 <p>{r.summary}</p><p>Topic estimate · {r.category}</p>
 {!r.sensitive&&<>
 <strong>{[r.urgent?'Urgent':null,r.task?'Request':null,r.question?'Question':null].filter(Boolean).join(' · ')||'Message'}</strong>
 <p>{r.language} · Tone estimate — {r.tone}</p>
 {r.time.length>0&&<p>Time mentioned — {r.time.join(', ')}</p>}
 {r.earlier.length>0&&<p>Earlier time references — {r.earlier.join(', ')}</p>}
 {r.previous.length>0&&<details><summary>Earlier context</summary>{r.previous.map((m,i)=><p key={i}>{m.sender} — {m.text}</p>)}</details>}
 </>}</article></>}
 </section>}
 </>}
 </div>
}
