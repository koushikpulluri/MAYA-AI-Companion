import {useEffect,useRef,useState} from 'react';
import {outputs,SpeakerTest,speakerError} from './playback';

export function Speaker({onPlaying}:{onPlaying:(active:boolean)=>void}){
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [selected,select]=useState('');
  const [volume,setVolume]=useState(30);
  const [busy,setBusy]=useState(false);
  const [message,show]=useState('');
  const current=useRef<SpeakerTest|null>(null);

  function stop(reason:string){
    current.current?.stop();
    current.current=null;
    setBusy(false);
    onPlaying(false);
    show(reason);
  }
  useEffect(()=>{
    let alive=true, revision=0;
    async function refresh(){
      const request=++revision;
      try{
        const list=outputs(await navigator.mediaDevices.enumerateDevices());
        if(!alive || request!==revision)return;
        setDevices(list);
        if(selected && !list.some(d=>d.deviceId===selected)){
          stop('Selected output unavailable. Check the output before restarting.');
          select('');
        }
      }catch{
        if(alive && request===revision)show('Unable to list devices. Try System default.');
      }
    }
    const leave=()=>{if(current.current)stop('Test stopped.')};
    const hide=()=>{if(document.hidden)leave()};
    const change=()=>{if(current.current)stop('Devices changed. Check your output and retry.');void refresh()};
    void refresh();
    navigator.mediaDevices?.addEventListener('devicechange',change);
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',leave);
    return ()=>{
      alive=false;
      navigator.mediaDevices?.removeEventListener('devicechange',change);
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',leave);
      leave();
    };
  },[selected,onPlaying]);

  function start(){
    if(current.current)return;
    const test=current.current=new SpeakerTest();
    setBusy(true);
    onPlaying(true);
    show('');
    const finish=(reason:string)=>{if(current.current===test)stop(reason)};
    void test.play(selected,volume,finish).catch(error=>finish(speakerError(error)));
  }
  return <section className="mic-test speaker-test">
    <div className="row"><h3>Speaker test</h3><small className={busy?'live':''}>{busy?'Testing':'Ready'}</small></div>
    <p>Listen for three rising tones. This local test leaves Windows volume unchanged.</p>
    <label>Output device
      <select id="speaker-device" disabled={busy} value={selected} onChange={e=>{select(e.target.value);show('')}}>
        <option value="">System default</option>
        {devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Output '+(i+1)}</option>)}
      </select>
    </label>
    {!devices.length && <p>Choose your default output in Windows Sound settings. Reopen Voice to refresh the list.</p>}
    <label>Test volume · {volume}%{volume===0?' (muted)':''}
      <input type="range" min="0" max="100" value={volume} onChange={e=>{
        const v=e.target.valueAsNumber;
        setVolume(v);
        current.current?.setVolume(v);
      }}/>
    </label>
    <button id="speaker-toggle" className="primary" disabled={!busy && !volume}
      onClick={()=>busy?stop('Test stopped.'):start()}>{busy?'Stop playback':'Test speaker'}</button>
    <output role="status">{message}</output>
  </section>;
}
