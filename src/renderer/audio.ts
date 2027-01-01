export function level(samples:Float32Array){
  let power=0,peak=0;
  for(const s of samples){power+=s*s;peak=Math.max(peak,Math.abs(s))}
  const db=Math.max(-80,Math.min(0,10*Math.log10(power/(samples.length||1))));
  return {db:Math.round(db),percent:Math.round((db+80)*1.25),clipping:peak>=0.99};
}

export function micError(e:unknown){
  switch((e as Error)?.name){
    case 'NotAllowedError': case 'SecurityError':
      return 'Access denied. Check Windows Settings > Privacy & security > Microphone and allow desktop apps.';
    case 'OverconstrainedError': case 'NotFoundError':
      return 'Microphone unavailable. Reconnect it or choose System default.';
    case 'NotReadableError': case 'AbortError':
      return 'Cannot open this input. Close other audio apps and retry.';
    default: return 'Microphone test unavailable. Check your audio device and restart MAYA.';
  }
}

// A cancelled request can still resolve after the OS permission dialog closes.
export class Capture {
  private closed=false;
  private stream?:MediaStream;
  private context?:AudioContext;
  private frame=0;
  constructor(private permit:(active:boolean)=>Promise<boolean>){}
  async open(id:string,ready:(name:string)=>void,update:(value:ReturnType<typeof level>)=>void,lost:()=>void){
    if(!await this.permit(true)) throw new Error('Unavailable');
    if(this.closed) return;
    const stream=await navigator.mediaDevices.getUserMedia({
      audio:id?{deviceId:{exact:id}}:true,video:false
    });
    if(this.closed){stream.getTracks().forEach(t=>t.stop());return}
    this.stream=stream;
    const track=stream.getAudioTracks()[0];
    if(!track || track.readyState==='ended'){lost();return}
    track.onended=lost;
    const context=this.context=new AudioContext();
    const analyser=context.createAnalyser();
    analyser.fftSize=2048;
    const source=context.createMediaStreamSource(stream);
    source.connect(analyser); // No speaker destination, recording or upload.
    await context.resume();
    if(this.closed)return;
    const samples=new Float32Array(analyser.fftSize);
    ready(track.label||'Selected microphone');
    let last=-Infinity;
    const tick=(time:number)=>{
      if(this.closed)return;
      if(time-last>=65){
        last=time;
        analyser.getFloatTimeDomainData(samples);
        update(level(samples));
      }
      this.frame=requestAnimationFrame(tick);
    };
    this.frame=requestAnimationFrame(tick);
  }
  stop(){
    if(this.closed)return;
    this.closed=true;
    if(this.frame)cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});
    void this.context?.close().catch(()=>{});
    void this.permit(false).catch(()=>{});
  }
}
