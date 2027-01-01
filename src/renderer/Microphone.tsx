import {useEffect,useRef,useState} from 'react';
import {Capture,level,micError} from './audio';

const quiet=level(new Float32Array());
export function Microphone({onMic}:{onMic:(s:string)=>void}){
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [selected,setSelected]=useState('');
  const [status,setStatus]=useState('Mic off');
  const [message,setMessage]=useState('');
  const [value,setValue]=useState(quiet);
  const [peak,setPeak]=useState(-80);
  const current=useRef<Capture|null>(null);
  const mounted=useRef(false);
  const busy=status!=='Mic off';
  async function refresh(){
    try{
      const list=await navigator.mediaDevices.enumerateDevices();
      if(!mounted.current)return;
      const inputs=list.filter(d=>d.kind==='audioinput' && d.deviceId && d.deviceId!=='default');
      setDevices(inputs);
      setSelected(old=>inputs.some(d=>d.deviceId===old)?old:'');
    }catch{if(mounted.current)setDevices([])}
  }
  function stop(reason:string){
    const session=current.current;
    current.current=null;
    session?.stop();
    onMic('Mic off');
    if(!mounted.current)return;
    setStatus('Mic off');setValue(quiet);setMessage(reason);
  }
  useEffect(()=>{
    mounted.current=true;
    const hidden=()=>{if(document.hidden && current.current) stop('Test stopped while MAYA was hidden.')};
    const leave=()=>stop('Test stopped.');
    void refresh();
    navigator.mediaDevices?.addEventListener('devicechange',refresh);
    document.addEventListener('visibilitychange',hidden);
    window.addEventListener('pagehide',leave);
    return ()=>{
      mounted.current=false;
      navigator.mediaDevices?.removeEventListener('devicechange',refresh);
      document.removeEventListener('visibilitychange',hidden);
      window.removeEventListener('pagehide',leave);
      leave();
    };
  },[]);
  async function start(){
    if(current.current)return;
    const session=current.current=new Capture(active=>window.maya.microphone(active));
    setPeak(-80);setMessage('Opening input…');setStatus('Starting mic');onMic('Starting mic');
    try{
      await session.open(selected,name=>{
        setStatus('Mic on');onMic('Mic on');setMessage(name);void refresh();
      },v=>{setValue(v);setPeak(p=>Math.max(p,v.db))},
      ()=>{if(current.current===session)stop('Input disconnected. Select an input and retry.')});
    }catch(e){if(current.current===session)stop(micError(e))}
  }
  return <section className="mic-test">
    <div className="row"><h3>Microphone test</h3><small className={busy?'live':''}>{status}</small></div>
    <p>Local level check only. No audio is saved, played back or sent to the online service.</p>
    <label>Input device
      <select disabled={busy} value={selected} onChange={e=>setSelected(e.target.value)}>
        <option value="">System default</option>
        {devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Input '+(i+1)}</option>)}
      </select>
    </label>
    <p>{devices.length?devices.length+' other input options. Stop before switching.':'More device names may appear after the first test.'}</p>
    <div className="row readings"><span>Level {value.db} dBFS</span><span>Peak RMS {peak} dBFS</span></div>
    <progress aria-label="Microphone level" value={value.percent} max={100}/>
    <div className="advice">{status==='Mic on'?(value.clipping?'Too loud · move back':value.db<-60?'Quiet · try speaking':'Signal detected'):'Speak normally, then pause.'}</div>
    <button className="primary" id="mic-toggle" onClick={()=>busy?stop('Test stopped.'):void start()}>
      {busy?'Stop mic test':'Start mic test'}
    </button>
    <output role="status">{message}</output>
  </section>;
}
