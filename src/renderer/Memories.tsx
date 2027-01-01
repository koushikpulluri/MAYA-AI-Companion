import {useEffect,useState} from 'react';
import type {Request as MemoryAction,Snapshot} from '../desktop/conversation.cjs';
import type {Entry} from '../desktop/memory.cjs';

type Draft=Pick<Entry,'category'|'text'>&{id?:string;token?:string};
const categories=['Identity','Relationship','Preference','Life','Goal','Project','Milestone','Behavior','Important date','Personal','Instruction'];
const titles:Record<string,string>={Relationship:'Relationships',Preference:'Preferences',Goal:'Goals',Project:'Active projects',Milestone:'Milestones',Behavior:'Behaviors','Important date':'Dates',Instruction:'Instructions'};
const group=(x:Entry)=>/^(my name is |name:)/i.test(x.text)?'Identity':x.category;
export function Memories({revision}:{revision:number}){
  const [items,setItems]=useState<Entry[]>([]);
  const [mode,setMode]=useState<Snapshot['mode']>('off');
  const [pending,setPending]=useState<Snapshot['pending']>([]);
  const [busy,wait]=useState(true);
  const [draft,edit]=useState<Draft>();
  const [step,stage]=useState<'edit'|'review'|'delete'>('edit');
  const [notice,show]=useState('');
  const [filter,select]=useState('All');
  const [query,search]=useState('');
  const [locked,lock]=useState(true);
  async function send(action:MemoryAction){
    wait(true);show('');
    try{
      const result=await window.maya.memories(action);
      setItems(result.items);setMode(result.mode);setPending(result.pending);
      if(result.error){show(result.error);if(action.op==='list')lock(true);return}
      lock(false);
      if(action.op!=='list'){
        edit(undefined);search('');select('All');
        show(action.op==='recall'?(action.enabled?'Selected for your next Talk session.':'Removed from future Talk sessions.'):action.op==='mode'?'Voice memory setting saved.':action.op==='dismiss'?'Suggestion discarded.':action.op==='delete'?'Memory deleted.':'Saved on this PC.');
      }
    }catch{lock(true);show('Could not access memories. Close this panel and retry.')}
    finally{wait(false)}
  }
  useEffect(()=>{void send({op:'list'})},[revision]);
  function start(value:Draft,remove=false){
    edit(value);stage(remove?'delete':'edit');show('');
  }
  const matches=items.filter(x=>(filter==='All'||group(x)===filter)&&(x.category+' '+x.text).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="scroll memories">
    <div className="row"><h3>MAYA Memory</h3><small>{items.length} / 500</small></div>
    <p>Encrypted on this PC across MAYA profiles. Automatic memory saves useful facts and shares selected details with the voice service when Talk starts. Your name and family come first.</p>
    <output role="status">{busy?'Working…':notice}</output>
    <fieldset disabled={busy||locked}>
      {draft?<section>
        {step==='edit'?<>
          <h3>{draft.id?'Edit memory':'New memory'}</h3>
          <label>Category<select value={draft.category} onChange={e=>edit({...draft,category:e.target.value})}>
            {categories.map(c=><option key={c}>{c}</option>)}</select></label>
          <label>What should MAYA remember?
            <textarea autoFocus maxLength={500} rows={4} value={draft.text} placeholder="I am learning Python."
              onChange={e=>edit({...draft,text:e.target.value})}/></label>
          <small>{draft.text.length} / 500 · Leave out passwords and API keys.</small>
          <div className="voice-actions">
            <button className="primary" disabled={!draft.text.trim()} onClick={()=>{show('');stage('review')}}>Review</button>
            <button onClick={()=>edit(undefined)}>Cancel</button>
          </div>
        </>:<>
          <h3>{step==='delete'?'Delete this memory?':'Save this memory?'}</h3>
          <p>{draft.category}</p><p className="fact">{draft.text.trim().replace(/\s+/gu,' ')}</p>
          <div className="voice-actions">
            {step==='delete'?<button onClick={()=>send({op:'delete',confirmed:true,id:draft.id!})}>Confirm deletion</button>:
              <><button className="primary" onClick={()=>draft.token?send({op:'approve',token:draft.token,confirmed:true,category:draft.category,text:draft.text}):send({op:'save',id:draft.id,category:draft.category,text:draft.text,confirmed:true})}>Approve &amp; save</button>
              <button onClick={()=>{show('');stage('edit')}}>Edit</button></>}
            <button onClick={()=>{show('');edit(undefined)}}>Cancel</button>
          </div>
        </>}
      </section>:<>
        <section>
          <label>Voice memory<select id="memory-mode" value={mode} onChange={e=>send({op:'mode',mode:e.target.value as Snapshot['mode']})}>
            <option value="off">Off · manual only</option>
            <option value="review">Review every suggestion</option>
            <option value="auto">Basic · routine facts only</option>
            <option value="natural">Automatic · remember and personalize</option>
          </select></label>
          <p>{mode==='natural'?'Automatic memory is on. A saved name enables a greeting in your next Talk session. Conflicting names wait for review.':mode==='off'?'Automatic saving and recall are off.':'Switch to Automatic for family details and personalized greetings.'}</p>
          <p>Basic and Review retain previously shared facts. Off disables recall. The voice service transcribes speech when enabled. Anyone near the mic can be heard. Avoid sharing secrets. Changes take effect next session.</p>
        </section>
        {pending.length>0&&<><h3>Review before saving ({pending.length})</h3><p>Unsaved suggestions expire when you quit or lock the PC.</p></>}
        {pending.map(x=><section key={x.token}>
          <strong>{x.category}</strong><p className="fact">{x.text}</p>
          <div className="voice-actions"><button onClick={()=>{start(x);stage('review')}}>Review suggestion</button>
          <button onClick={()=>send({op:'dismiss',token:x.token})}>Discard</button></div>
        </section>)}
        <button className="primary" id="add-memory" onClick={()=>start({category:'Personal',text:''})}>+ Add memory</button>
        <div className="memory-filters" aria-label="Memory categories">
          {['All',...categories].map(k=><button key={k} aria-pressed={filter===k} onClick={()=>select(k)}>{titles[k]??k}</button>)}
        </div>
        <input type="search" placeholder="Search memories or categories" aria-label="Search memories" value={query} onChange={e=>search(e.target.value)}/>
        {!busy&&!locked&&!matches.length&&<p>{items.length?'No matching memories.':'No memories saved yet.'}</p>}
        {matches.map(x=><section key={x.id} className="memory-card" data-group={group(x)}>
          <div className="row"><strong>{titles[group(x)]??group(x)}</strong><small>Saved {new Date(x.updated).toLocaleDateString()}</small></div>
          <p className="fact">{x.text}</p>

          <div className="voice-actions"><button onClick={()=>start(x)}>Edit</button><button onClick={()=>start(x,true)}>Delete</button></div>
        </section>)}
      </>}
    </fieldset>
  </div>;
}
