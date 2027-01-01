import {useQuota} from './useQuota';
import {useEffect,useRef,useState} from 'react';
import type {Choice,Preview,VoiceOptions} from '../desktop/voices.cjs';
import type {Account} from './Profiles';
import {Exchange,cached} from './exchange';

type Props={account:Account;blocked:boolean;onPreview:(v:boolean)=>void};
export function VoicePicker({account,blocked,onPreview}:Props){
  const [options,setOptions]=useState<VoiceOptions>();
  const [choice,setChoice]=useState<Choice>();
  const [language,setLanguage]=useState<Preview['language']>('English');
  const [confirmed,setConfirmed]=useState(false);
  const [saving,setSaving]=useState(false);
  const [status,setStatus]=useState('');
  const [message,show]=useState('');
  const current=useRef<Exchange|null>(null);
  const profile=account.state?.profiles.find(p=>p.id===account.state?.active);
  const {wait,caption}=useQuota(profile?.id);
  const local=!!profile && !!choice && cached(profile.id,{choice,language});
  useEffect(()=>setConfirmed(false),[account.state]);
  useEffect(()=>{
    let active=true;
    window.maya.preferences().then(o=>{
      if(active){setOptions(o);setChoice(o.saved);show(o.warning)}
    }).catch(()=>show('Voice settings unavailable. Reopen Settings.'));
    const stop=()=>current.current?.stop('Preview stopped.');
    const hide=()=>{if(document.hidden)stop()};
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',stop);
    return ()=>{
      active=false;
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',stop);
      stop();
    };
  },[]);
  async function save(value:Choice){
    setSaving(true);
    try{
      const o=await window.maya.preferences(value);
      setOptions(o);setChoice(o.saved);show('Saved on this PC. Talk will use these settings.');
    }catch{show('Could not save. Your previous settings are unchanged.')}
    finally{setSaving(false)}
  }
  function preview(){
    if(!profile || !choice || (!local && (!confirmed || wait>0)) || blocked || current.current)return;
    show('');
    onPreview(true);
    const call=current.current=new Exchange((s,done)=>{
      setStatus(done?'':s);
      if(done){
        current.current=null;
        onPreview(false);
        show(s==='Reply complete. Disconnected.'?'Preview complete.':s);
      }
    });
    void call.start(profile.id,{choice,language});
  }
  if(!options || !choice)return <p role="status">{message||'Loading voice settings…'}</p>;
  const dirty=Object.keys(choice).some(k=>choice[k as keyof Choice]!==options.saved[k as keyof Choice]);
  const busy=!!status;
  return <section className="mic-test voice-picker">
    <div className="row"><h3>MAYA’s voice</h3><small className={busy?'live':''}>{status||(dirty?'Unsaved':'Saved')}</small></div>
    <fieldset disabled={busy||saving} onChange={()=>show('')}>
      <label>Voice<select id="voice-name" value={choice.voice} onChange={e=>setChoice({...choice,voice:e.target.value as Choice['voice']})}>
        {Object.entries(options.voices).map(([name,hint])=><option key={name} value={name}>{name==='Default'?hint:name+' · '+hint}</option>)}
      </select></label>
      <label>Speaking style<select id="voice-style" value={choice.style} onChange={e=>setChoice({...choice,style:e.target.value as Choice['style']})}>
        {options.styles.map(s=><option key={s}>{s}</option>)}
      </select></label>
      <label>Personality<select id="voice-personality" value={choice.personality} onChange={e=>setChoice({...choice,personality:e.target.value as Choice['personality']})}>
        {options.personalities.map(s=><option key={s}>{s}</option>)}
      </select></label>
      <div className="voice-actions">
        <button id="save-voice" className="primary" disabled={!dirty} onClick={()=>save(choice)}>Save voice</button>
        <button id="reset-voice" onClick={()=>save(options.original)}>Restore default</button>
      </div>
      <label>Preview language<select id="preview-language" value={language} onChange={e=>setLanguage(e.target.value as Preview['language'])}>
        {Object.keys(options.samples).map(s=><option key={s}>{s}</option>)}
      </select></label>
      <p className="sample">{options.samples[language]}</p>
      <p>{local?'Saved in memory. Replay uses no API request.':'First preview uses quota. Identical greetings replay locally until MAYA closes or the cache fills.'} Microphone stays off.</p>
      {profile?<label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I verified that {profile.name} uses the free tier.</label>
        :<p>Select an active voice profile below to preview.</p>}
    </fieldset>
    {blocked && !busy && <p>Stop the current audio test before previewing.</p>}
    <button id="preview-voice" className="primary" disabled={!busy && ((!local && (!confirmed || wait>0))||!profile||saving||blocked||account.pending)}
      onClick={()=>busy?current.current?.stop('Preview stopped.'):preview()}>{busy?'Stop preview':local?'Replay locally':'Preview voice'}</button>
    <output role="status">{message}</output><p>{local?'Local playback only. No connection required.':caption}</p>
  </section>;
}
