import {useEffect,useRef,useState} from 'react';
import {WakeInput} from './wakeInput';
import {distance,matches,type Pattern} from './detector';

type Props={blocked:boolean;active:(v:boolean)=>void;onMic:(s:string)=>void};
export function WakeSettings({blocked,active,onMic}:Props){
  const [phrase,setPhrase]=useState('Hey Maya');
  const [sensitivity,setSensitivity]=useState(50);
  const [templates,setTemplates]=useState<Pattern[]>([]);
  const [message,show]=useState('');
  const [busy,setBusy]=useState(false);
  const [capturing,setCapturing]=useState(false);
  const [pending,setPending]=useState(true);
  const current=useRef<WakeInput|null>(null);
  function stop(){
    if(!current.current)return;
    current.current.stop();current.current=null;
    onMic('Mic off');active(false);setBusy(false);setCapturing(false);
  }
  useEffect(()=>{
    let mounted=true;
    window.maya.wake().then(v=>{
      if(!mounted || !v)return;
      setPhrase(v.phrase);setTemplates(v.templates);setSensitivity(v.sensitivity);
      show('Saved on this PC. Click Talk to start.');
    }).catch(()=>show('Cannot read saved examples. Train again or delete them.')).finally(()=>setPending(false));
    const hide=()=>{if(document.hidden){stop();show('Local check stopped.')}};
    document.addEventListener('visibilitychange',hide);
    return ()=>{mounted=false;document.removeEventListener('visibilitychange',hide);stop()};
  },[]);
  function record(test:boolean){
    if(blocked || current.current)return;
    const input=current.current=new WakeInput();
    active(true);setBusy(true);show('Opening local microphone...');onMic('Starting mic');
    void input.open(sample=>{
      if(current.current!==input)return;
      stop();
      if(test){
        show(matches(sample,templates,sensitivity)?'Match detected locally.':'No match. Try again or adjust sensitivity.');
        return;
      }
    },()=>{
      onMic('Mic on');setCapturing(!test);
      show(test?'Speak now, then pause.':'Speak now, then click Use example.');
    },reason=>{stop();show(reason)},true,!test);
  }
  function accept(){
    const sample=current.current?.finishExample();
    stop();
    if(!sample){show('No clear phrase. Record again, speak clearly and pause briefly.');return}
    if(templates.length && templates.every(t=>distance(t,sample)>.30)){
      if(templates.length===1){
        setTemplates([sample]);
        show('Examples differed. Kept the latest as example 1. Repeat it for example 2.');
      }else show('That sounded different. Repeat example 3 or retrain.');
      return;
    }
    setTemplates([...templates,sample]);
    show(templates.length===2?'Ready. Test locally, then Save wake phrase.':'Example captured. Repeat at your normal pace.');
  }
  async function save(remove=false){
    setPending(true);
    try{
      await window.maya.wake(remove?null:{phrase:phrase.trim(),sensitivity,templates});
      if(remove){setTemplates([]);setPhrase('Hey Maya');setSensitivity(50)}
      show(remove?'Saved phrase and examples deleted.':'Saved. Click Talk and say your phrase.');
    }catch{show('Could not update protected wake settings. Check the phrase and Windows encryption.')}
    finally{setPending(false)}
  }
  const ready=templates.length===3;
  return <section className="mic-test wake">
    <div className="row"><h3>Local wake phrase</h3><small>{busy?'Mic active':templates.length+' / 3 examples'}</small></div>
    <p>Record the same short phrase three times. Click Record, say it once, pause briefly and click Use example. Only encrypted sound features are saved on this PC when you choose Save.</p>
    <fieldset disabled={busy||blocked||pending}>
      <label>Wake phrase<input id="wake-phrase" maxLength={48} value={phrase} onChange={e=>{setPhrase(e.target.value);setTemplates([]);show('Train three examples for the new phrase.')}}/></label>
      <label>Sensitivity · {sensitivity}%<input id="wake-level" type="range" min="0" max="100" value={sensitivity} onChange={e=>{setSensitivity(e.target.valueAsNumber);show('Test and save to apply.')}}/></label>
      <p>Higher sensitivity accepts more variations and can cause false starts.</p>
    </fieldset>
    <output role="status">{message}</output>
    {busy && <div className="voice-actions">
      {capturing && <button id="wake-use" className="primary" onClick={accept}>Use example</button>}
      <button onClick={()=>{stop();show('Recording discarded.')}}>Cancel recording</button>
    </div>}
    {!busy && <fieldset disabled={blocked||pending}>
      <div className="voice-actions">
        <button className="primary" id="wake-record" disabled={phrase.trim().length<2} onClick={()=>record(ready)}>{ready?'Test locally':'Record example '+(templates.length+1)}</button>
        <button disabled={!ready} onClick={()=>save()}>Save wake phrase</button>
        <button disabled={!templates.length} onClick={()=>{setTemplates([]);show('Train again. The saved phrase stays until you save or delete.')}}>Retrain</button>
        <button onClick={()=>save(true)}>Delete saved phrase</button>
      </div>
    </fieldset>}
  </section>;
}
