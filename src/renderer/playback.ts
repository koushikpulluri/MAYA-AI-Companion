type RoutedContext = AudioContext & {setSinkId?:(id:string)=>Promise<void>};

export function outputs(list:MediaDeviceInfo[]){
  return list.filter(d=>d.kind==='audiooutput' && d.deviceId && d.deviceId!=='default');
}

export function speakerError(error:unknown){
  switch((error as DOMException)?.name){
    case 'NotAllowedError': return 'Output access denied. Choose System default and try again.';
    case 'NotFoundError': return 'Output disconnected. Check Windows sound settings and choose another device.';
    case 'NotSupportedError': return 'Device selection is unavailable. Choose System default.';
    default: return 'Playback failed. Check Windows sound settings and retry.';
  }
}

export class SpeakerTest {
  private context?: RoutedContext;
  private gain?: GainNode;
  private timer?: number;
  private volume=30;

  setVolume(value:number){
    this.volume=Math.max(0,Math.min(100,value));
    if(this.gain && this.context)
      this.gain.gain.setTargetAtTime(this.volume*0.0015,this.context.currentTime,0.015);
  }

  async play(id:string,volume:number,finish:(message:string)=>void){
    this.stop();
    this.setVolume(volume);
    const ctx:RoutedContext=this.context=new AudioContext();
    const end=(message:string)=>{
      if(this.context!==ctx)return;
      this.stop();
      finish(message);
    };
    this.timer=window.setTimeout(()=>end('Playback timed out. Check your output and retry.'),8000);
    try{
      if(id){
        if(!ctx.setSinkId)throw new DOMException('No routing','NotSupportedError');
        await ctx.setSinkId(id);
        if(this.context!==ctx)return;
      }
      await ctx.resume();
      if(this.context!==ctx)return;
      const gain=this.gain=ctx.createGain();
      gain.gain.value=0;
      this.setVolume(this.volume);
      gain.connect(ctx.destination);
      const start=ctx.currentTime+0.06;
      [440,554.37,659.25].forEach((hz,i)=>{
        const tone=ctx.createOscillator(),env=ctx.createGain();
        const time=start+i*0.85;
        tone.frequency.value=hz;
        env.gain.setValueAtTime(0,time);
        env.gain.linearRampToValueAtTime(1,time+0.03);
        env.gain.linearRampToValueAtTime(0,time+0.72);
        tone.connect(env);
        env.connect(gain);
        if(i===2)tone.onended=()=>end('Test finished. Did you hear all three tones?');
        tone.start(time);
        tone.stop(time+0.8);
      });
    }catch(error){end(speakerError(error))}
  }

  stop(){
    if(this.timer!==undefined)window.clearTimeout(this.timer);
    this.timer=undefined;
    const ctx=this.context;
    this.context=undefined;
    this.gain?.disconnect();
    this.gain=undefined;
    if(ctx)void ctx.close().catch(()=>{});
  }
}
