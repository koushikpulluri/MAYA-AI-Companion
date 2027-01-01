import {useEffect,useRef,useState} from 'react';
import type {Item,Kind,PlanRequest,PlanResult} from '../desktop/planner.cjs';
import './planner.css';
import {Workspace} from './Workspace';
import type {Findings,StudyAction} from '../desktop/research.cjs';

export type PlannerBridge={study:(action:StudyAction)=>Promise<Findings|string>;planner:(a:PlanRequest)=>Promise<PlanResult>};
const pad=(n:number)=>String(n).padStart(2,'0');
function stamp(ms:number){
 const d=new Date(ms);
 return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
}
const titles={task:'Tasks',reminder:'Reminders',timer:'Timers',note:'Notes',today:'Today'};
const labels={task:'task',note:'note',timer:'timer',reminder:'reminder'};
function alertTone(){
 try{
  const ctx=new AudioContext();
  const tone=ctx.createOscillator(),gain=ctx.createGain(),start=ctx.currentTime;
  tone.type='sine';tone.frequency.setValueAtTime(680,start);tone.frequency.exponentialRampToValueAtTime(980,start+.12);
  gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.085,start+.025);
  gain.gain.exponentialRampToValueAtTime(.0001,start+.52);
  tone.connect(gain).connect(ctx.destination);
  tone.start();tone.stop(start+.55);tone.onended=()=>void ctx.close();
 }catch{}
}
export function usePlanner(open:()=>void){
 const [rows,set]=useState<Item[]>([]);
 const [error,fail]=useState('');
 const serial=useRef(0);
 async function run(a:PlanRequest){
  if(!window.maya.planner)return false;
  const id=++serial.current;
  try{
   const r=await window.maya.planner(a);
   if(id===serial.current){set(r.items);fail(r.error||'')}
   return !r.error;
  }catch{fail('Planner is unavailable. Try again.');return false}
 }
 useEffect(()=>{
  void run({op:'list'});
  return window.maya.listen?.((id,e)=>{
   if(id!=='planner')return;
   void run({op:'list'});
   if(e.kind==='due')alertTone();
   if(e.kind==='alertSpeech'){
    try{
     const voice=window.speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith('en'));
     if(!voice){alertTone();return}
     const question=new SpeechSynthesisUtterance(e.text);
     question.voice=voice;question.lang=voice.lang;question.pitch=1.08;
     question.onerror=alertTone;
     window.speechSynthesis.speak(question);
    }catch{alertTone()}
   }
   if(e.kind==='open')open();
  });
 },[]);
 return {rows,error,run,due:rows.filter(i=>i.ring).length};
}
function Snooze({save}:{save:(seconds:number)=>void}){
 const [editing,edit]=useState(false),[unit,scale]=useState(60),[amount,change]=useState('5');
 const seconds=Number(amount)*unit;
 if(!editing)return <button onClick={()=>edit(true)}>Snooze…</button>;
 return <>
  <input aria-label="Snooze duration" style={{width:80}} type="number" min={1} max={86400/unit} step={1} value={amount} onChange={e=>change(e.target.value)}/>
  <select aria-label="Snooze unit" style={{width:110}} value={unit} onChange={e=>scale(Number(e.target.value))}><option value={1}>Seconds</option><option value={60}>Minutes</option></select>
  <button disabled={!Number.isInteger(Number(amount))||seconds<1||seconds>86400} onClick={()=>save(seconds)}>Snooze</button>
  <button onClick={()=>edit(false)}>Back</button>
 </>;
}
export function Planner({agenda,ask}:{agenda:ReturnType<typeof usePlanner>;ask:(text:string)=>Promise<boolean>}){
 const [extra,view]=useState('');
 const [exported,status]=useState('');
 const {rows,error,run}=agenda;
 const [tab,select]=useState<Kind|'today'>('today');
 const [query,search]=useState('');
 const [edit,form]=useState<Item|null>();
 const [deleting,confirm]=useState('');
 const [now,tick]=useState(Date.now);
 const [saving,busy]=useState(false);
 const [history,show]=useState(false);
 useEffect(()=>{const timer=setInterval(()=>tick(Date.now()),1000);return ()=>clearInterval(timer)},[]);
 const today=stamp(now).slice(0,10);
 const kind=tab==='today'?'task':tab;
 const completed=rows.filter(i=>i.kind==='task'&&i.done&&stamp(i.updated).startsWith(today)).length;
 const due=rows.filter(r=>r.ring);
 const list=rows.filter(i=>!i.ring&&(tab==='today'?!i.done&&i.kind!=='note'&&(i.due?stamp(i.due).slice(0,10)<=today:i.kind==='task'):i.kind===tab&&(history||!i.done))&&i.text.toLowerCase().includes(query.trim().toLowerCase()))
 .sort((a,b)=>Number(a.done)-Number(b.done)||Number(b.priority==='high')-Number(a.priority==='high')||(a.due||Infinity)-(b.due||Infinity)||b.updated-a.updated);
 function item(i:Item){
  const send=(op:string)=>void run({op,id:i.id});
  const left=Math.max(0,Math.ceil((i.due-now)/1000));
  return <article key={i.id} className={i.ring?'dueNow':''}>
   <small>{i.ring?'Due now · ':i.done?'Closed · ':''}{labels[i.kind]}{i.priority==='high'?' · High priority':''}
   {i.due>0&&!i.done&&' · '+(i.kind==='timer'&&!i.ring?Math.floor(left/60)+':'+pad(left%60):new Date(i.due).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}
   {i.repeat!=='once'?' · '+i.repeat:''}</small>
   <p dir="auto">{i.text}</p>
   <div className="planActions">
   {deleting===i.id?<><strong>Delete permanently?</strong><button onClick={()=>{void run({op:'delete',id:i.id,confirmed:true});confirm('')}}>Delete now</button><button onClick={()=>confirm('')}>Keep</button></>:<>
    {i.ring&&<><Snooze save={seconds=>void run({op:'snooze',id:i.id,seconds})}/><button onClick={()=>send('dismiss')}>Dismiss</button></>}
    {i.kind==='task'&&<button onClick={()=>send(i.done?'reopen':'complete')}>{i.done?'Reopen':'Complete'}</button>}
    {!i.done&&!i.ring&&<button onClick={()=>{select(i.kind);form(i)}}>Edit</button>}
    {!i.done&&['timer','reminder'].includes(i.kind)&&<button onClick={()=>send('cancel')}>Cancel {labels[i.kind]}</button>}
    {!i.done&&i.due>0&&['task','reminder'].includes(i.kind)&&<button onClick={()=>void window.maya.study({op:'calendar',id:i.id}).then(r=>status(String(r))).catch(()=>status('Export failed.'))}>Export .ics</button>}
    <button onClick={()=>confirm(i.id)}>Delete</button>
   </>}
   </div>
  </article>
 }
 return <section className="planner">
  <div className="planTabs">{(Object.keys(titles) as (keyof typeof titles)[]).map(k=><button key={k} aria-pressed={!extra&&tab===k} onClick={()=>{view('');status('');select(k);form(undefined);search('');confirm('');show(false)}}>{titles[k]}</button>)}{['Research','Study','Meetings'].map(k=><button key={k} aria-pressed={extra===k} onClick={()=>{view(k);status('')}}>{k}</button>)}</div>
  {exported&&<p role="status">{exported}</p>}
  {error&&<p role="alert">{error}</p>}
  {extra?<Workspace key={extra} mode={extra} rows={rows} ask={ask} run={run}/>:edit!==undefined?<form key={edit?.id??kind} onSubmit={async e=>{
   e.preventDefault();if(saving)return;
   const data=new FormData(e.currentTarget);
   busy(true);
   const ok=await run({op:edit?'edit':'add',kind,id:edit?.id,text:String(data.get('text')||'').trim()||(kind==='timer'?'Timer':''),
    when:data.has('when')?String(data.get('when')):undefined,seconds:kind==='timer'?Number(data.get('duration'))*Number(data.get('unit')):undefined,
    repeat:data.get('repeat') as Item['repeat']||'once',priority:data.get('priority') as Item['priority']||'normal'});
   busy(false);if(ok){form(undefined);search('');select(kind)}
  }}>
   <strong>{edit?'Edit':'New'} {labels[kind]}</strong>
   <label>{kind==='note'?'Note':'Title'}<textarea autoFocus name="text" rows={kind==='note'?7:2} required={kind!=='timer'} maxLength={kind==='note'?4000:300} defaultValue={edit?.text} placeholder={kind==='timer'?'Timer':kind==='note'?'Capture an idea…':'What do you want to remember?'}/></label>
   {kind==='timer'?<div className="planActions"><label>Duration<input type="number" name="duration" min="1" max="31536000" required defaultValue={edit?Math.max(1,Math.ceil((edit.due-now)/1000)):10}/></label><label>Unit<select name="unit" defaultValue={edit?'1':'60'}><option value="1">Seconds</option><option value="60">Minutes</option><option value="3600">Hours</option></select></label></div>:kind!=='note'&&<label>{kind==='task'?'Deadline (optional)':'Alert time'}<input name="when" type="datetime-local" required={kind==='reminder'} defaultValue={edit?.due?stamp(edit.due):kind==='reminder'?stamp(now+3600000):''}/></label>}
   {kind==='reminder'&&<label>Repeat<select name="repeat" defaultValue={edit?.repeat}><option value="once">Once</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>}
   {kind==='task'&&<label>Priority<select name="priority" defaultValue={edit?.priority}><option value="normal">Normal</option><option value="high">High</option></select></label>}
   <div className="planActions"><button className="primary" disabled={saving}>{kind==='timer'?'Start timer':'Save'}</button><button type="button" onClick={()=>form(undefined)}>Cancel</button></div>
  </form>:<>
   {tab==='today'&&!query&&<div className="daySummary"><strong>{new Date(now).getHours()<12?'Morning plan':new Date(now).getHours()<18?'Today’s plan':'Evening review'}</strong><small>{list.length+due.length} pending · {completed} tasks completed today</small></div>}
   {tab==='today'&&<small className="planClock">{new Date(now).toLocaleString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'})}</small>}
   <div className="planActions"><input type="search" placeholder={'Search '+titles[tab].toLowerCase()} aria-label="Search planner" value={query} onChange={e=>search(e.target.value)}/><button className="primary" onClick={()=>form(null)}>+ New {labels[kind]}</button></div>
   {tab!=='today'&&tab!=='note'&&<button onClick={()=>show(!history)}>{history?'Hide closed':'Show closed'}</button>}
   {due.map(item)}{list.map(item)}
   {!list.length&&!due.length&&<p>{query?'No matches.':tab==='today'?'Your day is clear. Add a task or ask MAYA to set a reminder.':'No '+titles[tab].toLowerCase()+' yet.'}</p>}
   <small>Stored on this PC. Keep MAYA open for alerts. Missed alerts appear when you return.</small>
  </>}
 </section>
}
