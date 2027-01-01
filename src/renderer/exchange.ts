import type {WakeConfig} from '../desktop/wake.cjs';
import type {TalkOptions,Choice,Preview,VoiceOptions} from '../desktop/voices.cjs';
import type {LiveEvent} from '../desktop/live.cjs';
import {audioStats as stats} from './diagnostics';
import {micError} from './audio';

export type LiveBridge={
  screen(action:import('../desktop/screen.cjs').DisplayRequest):Promise<import('../desktop/screen.cjs').ScreenReply>;
  talk(value?:TalkOptions):Promise<TalkOptions>;
  wake(value?:WakeConfig|null):Promise<WakeConfig|null>;
  background(mode:'minimized'|'local'|'cloud'|'off'):Promise<boolean>;
  halt(callback:()=>void):()=>void;
  preferences(value?:Choice):Promise<VoiceOptions>;
  live(op:'speechStart'|'keyboard'|'text'|'duplex'|'continuous'|'resume'|'preview'|'start'|'audio'|'stop',id:string,data?:string|Uint8Array|{profile:string;text:string;jpeg?:string}|{profile:string;preview:Preview}):Promise<boolean>;
  listen(callback:(id:string,event:LiveEvent)=>void):()=>void;
};

export function decode(data:string){
  const bytes=atob(data);
  if(!bytes.length || bytes.length%2)throw Error();
  const samples=new Float32Array(bytes.length/2);
  for(let i=0;i<samples.length;i++){
    const n=bytes.charCodeAt(i*2) | bytes.charCodeAt(i*2+1)<<8;
    samples[i]=(n<<16>>16)/32768;
  }
  return samples;
}

type Clip={data:string;rate:number};
const clips=new Map<string,Clip[]>();
const waits=new Map<string,number>();
let attempts=0;
export function clearProfileState(profile:string){
  waits.delete(profile);
  for(const key of clips.keys())if(JSON.parse(key)[0]===profile)clips.delete(key);
}
export function usage(profile:string){
  return {attempts,wait:Math.max(0,Math.ceil(((waits.get(profile)||0)-Date.now())/1000))};
}
function clipKey(profile:string,{choice,language}:Preview){
  return JSON.stringify([profile,choice.voice,choice.style,choice.personality,language]);
}
export function cached(profile:string,preview:Preview){
  return clips.has(clipKey(profile,preview));
}

export class Exchange{
  private id=crypto.randomUUID();
  private closed=false;
  private unsubscribe?:()=>void;
  private input?:AudioContext;
  private output?:AudioContext;
  private stream?:MediaStream;
  private node?:AudioWorkletNode;
  private cue=false;
  private duplex=false;
  private sources=new Map<AudioBufferSourceNode,{buffer:AudioBuffer;start:number;offset:number;voiced:boolean}>();
  private monitor?:ReturnType<typeof setInterval>;
  private gap?:ReturnType<typeof setTimeout>;
  private lastClock=0;
  private stalled=0;
  private rebuilt=false;
  private playbackLabel='';
  private boundary=false;
  private loudFrames=0;
  private ambient=90;
  private pendingVoice=0;
  private quietFrames=0;
  // 40 ms mono PCM. Reject very noisy or near-flat frames and
  // require consecutive speech-like frames to avoid clicking on a transient.
  private detectVoice(samples:Int16Array,rms:number){
    let changes=0,diff=0;
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1]!,b=samples[i]!;
      if((a<0)!==(b<0))changes++;
      diff+=(a-b)**2;
    }
    const rate=changes/samples.length;
    const voiced=!this.muted&&rms>Math.max(135,this.ambient*(this.queued?2.7:2.1))&&rate>.008&&rate<.39&&diff>samples.length*rms*rms*.001;
    if(!voiced){
      if(!this.queued&&rms<this.ambient*3)this.ambient=Math.max(30,Math.min(350,this.ambient*.93+rms*.07));
      if(++this.quietFrames>=5)this.pendingVoice=0;
      this.loudFrames=0;return;
    }
    this.quietFrames=0;
    if(++this.loudFrames<(rms>520?2:3))return;
    if(!this.pendingVoice){
      this.pendingVoice=1;
      void window.maya.live('speechStart',this.id).catch(()=>{});
    }
    if(this.queued){
      if(!this.boundary)this.suppressUntil=performance.now()+2000;
      this.cut();
    }
  }
  private next=0;
  private queued=0;
  private pending=0;
  private caption='';
  private fresh=true;
  private muted=false;
  private suppressUntil=0;
  private awaitingCapture=false;
  mute(value:boolean){
    if(this.closed)return;
    this.muted=value;
    if(value){
      this.awaitingCapture=this.permitted;
      this.release();
      if(!this.queued)this.update('Muted',false);
    }else if(this.awaitingCapture)void this.capture();
  }
  private cancelFallback?:()=>void;
  private speakFallback(text:string,finish:()=>void){
    this.subtitles?.(text);
    try{
      const engine=window.speechSynthesis;
      const voice=engine?.getVoices().find(v=>v.localService&&/^en/i.test(v.lang));
      if(!voice){finish();return}
      const line=new SpeechSynthesisUtterance(text);
      line.voice=voice;
      const end=()=>{
        if(this.cancelFallback!==cancel)return;
        this.cancelFallback=undefined;
        clearTimeout(timer);
        if(!this.closed)finish();
      };
      const cancel=()=>{this.cancelFallback=undefined;clearTimeout(timer);engine.cancel()};
      const timer=setTimeout(()=>{end();engine.cancel()},6500);
      this.cancelFallback=cancel;
      line.onend=line.onerror=end;
      this.update('Speaking',false);
      engine.speak(line);
    }catch{this.cancelFallback?.();finish()}
  }
  private afterGreeting=false;
  private done=false;
  private nextTurn=false;
  private local=false;
  private stay=false;
  private idle?:ReturnType<typeof setTimeout>;
  private pendingClip:Clip[]=[];
  private clipBytes=0;
  private permitted=false;
  private captureId=0;
  private sentAt=0;
  private packetAt=0;
  private lead=.025;
  private waitingText=false;
  constructor(private update:(status:string,finished:boolean)=>void,
    private failedText?:(text:string)=>void,private subtitles?:(text:string)=>void){}
  private draft='';
  private restore(){
    if(this.draft)this.failedText?.(this.draft);
    this.draft='';this.waitingText=false;
  }
  async sendText(text:string){
    if(this.closed)return false;
    this.fresh=true;this.suppressUntil=0;this.subtitles?.('');
    this.draft=text;
    this.sentAt=this.packetAt=0;
    this.clearSources();
    if(!this.duplex)this.release();
    this.afterGreeting=this.nextTurn=this.done=this.boundary=false;
    this.waitingText=true;
    this.update(this.stream?'Thinking with mic on':'Thinking',false);
    const ok=await window.maya.live('text',this.id,text);
    if(!ok){this.restore();this.stop('Message unavailable. Press Send to retry.')}
    return ok;
  }
  async start(profile:string,preview?:Preview,continuous=false,duplex=false,cue=false,background=false,initial?:string,jpeg?:string){
    this.draft=initial??'';
    this.stay=continuous&&background&&!preview;
    this.cue=cue;
    this.duplex=continuous && duplex && !preview;
    try{
      const key=preview?clipKey(profile,preview):'';
      const clip=clips.get(key);
      this.local=!!clip;
      if(!clip && usage(profile).wait){this.stop('Voice service paused. Retry in '+usage(profile).wait+'s.');return}
      this.update(clip?'Local replay':'Connecting',false);
      this.output=new AudioContext();
      await this.output.resume();
      if(this.closed)return;
      if(clip){
        for(const frame of clip)this.play(frame.data,frame.rate);
        this.done=true;
        return;
      }
      if(!preview)window.speechSynthesis?.getVoices();
      this.unsubscribe=window.maya.listen((id,event)=>{
        if(id!==this.id || this.closed)return;
        if(event.kind==='connected'){stats.connectionMs=event.ms;return}
        if(event.kind==='submitted'){
          stats.submissions++;this.sentAt=performance.now();this.packetAt=0;
          this.waitingText=true;this.update(this.stream?'Thinking with mic on':'Thinking',false);return;
        }
        if(event.kind==='error'||event.kind==='switching'){
          if(event.code)stats.lastCloseCode=event.code;
        }
        if(event.kind==='caption'){
          if(performance.now()<this.suppressUntil)return;
          this.caption=((this.fresh?'':this.caption)+event.text).slice(-1500);
          this.fresh=false;this.subtitles?.(this.caption.slice(-210));
        }
        if(event.kind==='switching'){
          this.subtitles?.('');this.fresh=true;
          this.awaitingCapture=false;this.suppressUntil=0;this.clearSources();this.release();
          this.boundary=this.afterGreeting=this.done=this.nextTurn=false;
          this.packetAt=0;
          if(event.reason==='replace')stats.interruptions++;
          else {
            stats.reconnects++;
            if(this.waitingText&&this.sentAt)this.restore();
          }
          this.sentAt=0;
          this.update(event.reason==='replace'?'Thinking':event.reason==='network'?'Reconnecting':'Switching voice model',false);
          return;
        }
        if(event.kind==='error'){
          stats.failures++;this.restore();
          if(event.wait)waits.set(profile,Date.now()+event.wait*1000);
          this.stop(event.message);
        }
        if(!preview && initial===undefined && event.kind==='ready'){
          if(this.queued)this.afterGreeting=true;
          else void this.capture();
        }
        if(['boundary','done','turn','interrupted'].includes(event.kind)){
          this.suppressUntil=0;this.fresh=true;
          if(event.kind==='interrupted')stats.interruptions++;
          else stats.completed++;
          this.waitingText=false;this.draft='';this.packetAt=this.sentAt=0;
        }
        if(this.duplex && event.kind==='interrupted')this.cut();
        if(this.duplex && event.kind==='boundary'){
          this.boundary=true;
          if(event.fallback&&!this.queued)this.speakFallback(event.fallback,()=>this.listening());
          else if(!this.queued)this.listening();
        }
        if(event.kind==='audio'){
          this.cancelFallback?.();
          const now=performance.now();
          if(now<this.suppressUntil)return;
          if(!this.packetAt&&this.sentAt)stats.firstAudioMs=Math.round(now-this.sentAt);
          if(this.packetAt){
            stats.maxPacketGapMs=Math.max(stats.maxPacketGapMs,Math.round(now-this.packetAt));
            if(!this.queued){stats.underruns++;this.lead=Math.min(.24,this.lead+.045)}
            else this.lead=Math.max(.025,this.lead-.002);
          }
          this.packetAt=now;
          if(preview){
            this.clipBytes+=event.data.length;
            if(this.clipBytes<=1000000)this.pendingClip.push({data:event.data,rate:event.rate});
          }
          try{this.play(event.data,event.rate)}catch{this.stop('Cannot play this reply. Check your default speaker.')}
        }
        if(event.kind==='done' || event.kind==='turn'){
          if(preview && this.pendingClip.length && this.clipBytes<=1000000){
            if(clips.size>=12)clips.delete(clips.keys().next().value!);
            clips.set(key,this.pendingClip);
          }
          this.nextTurn=continuous && !preview && event.kind==='turn';
          this.done=true;
          if(event.fallback&&!this.queued){
            this.release();
            this.speakFallback(event.fallback,()=>void this.finish());
          }else if(!this.queued)void this.finish();
        }
      });
      attempts++;
      const started=initial!==undefined?await window.maya.live('keyboard',this.id,{profile,text:initial,...(jpeg?{jpeg}:{})}):preview?await window.maya.live('preview',this.id,{profile,preview})
        :await window.maya.live(this.duplex?'duplex':continuous?'continuous':'start',this.id,profile);
      if(!started)
        this.stop('Cannot start. Check your active profile and close other audio tests.');
    }catch{this.stop('Unable to start voice. Check your audio output and restart MAYA.')}
  }
  private async finish(){
    this.subtitles?.('');
    clearTimeout(this.gap);
    if(this.closed)return;
    if(!this.nextTurn){this.stop((!this.subtitles&&this.caption.trim())||'Reply complete. Disconnected.');return}
    this.done=this.nextTurn=false;
    try{
      const ok=await window.maya.live('resume',this.id);
      if(this.closed)return;
      if(!ok){this.stop('Session ended. Reconnect when ready.');return}
      await this.capture();
    }catch{this.stop('Could not resume listening.')}
  }
  private listening(){
    this.subtitles?.('');
    clearTimeout(this.gap);
    if(this.closed)return;
    this.boundary=false;
    this.loudFrames=0;
    this.armIdle();
    this.update(this.muted?'Muted':'Listening',false);
  }
  private cut(){
    this.fresh=true;this.subtitles?.('');
    this.clearSources();
    this.listening();
  }
  private clearSources(){
    this.cancelFallback?.();
    clearTimeout(this.gap);
    clearInterval(this.monitor);
    this.monitor=undefined;
    this.playbackLabel='';
    for(const src of this.sources.keys()){
      src.onended=null;
      try{src.stop();src.disconnect()}catch{/* finished */}
    }
    this.sources.clear();
    this.loudFrames=0;this.queued=0;
    this.next=0;stats.bufferMs=0;
  }
  private armIdle(){
    clearTimeout(this.idle);
    if(this.stay)return;
    this.idle=setTimeout(()=>this.stop('Disconnected after 60 seconds of quiet.'),60000);
  }
  private async capture(){
    if(this.muted){this.awaitingCapture=true;this.update('Muted',false);return}
    this.awaitingCapture=false;
    const captureId=++this.captureId;
    try{
      this.update('Opening microphone',false);
      this.permitted=true;
      const allowed=await window.maya.microphone(true);
      if(this.closed || !this.permitted||captureId!==this.captureId)return;
      if(!allowed)throw new DOMException('Denied','NotAllowedError');
      const stream=await navigator.mediaDevices.getUserMedia({
        audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
      });
      if(this.closed || !this.permitted||captureId!==this.captureId){stream.getTracks().forEach(t=>t.stop());return}
      this.stream=stream;
      stream.getAudioTracks()[0]!.onended=()=>this.stop('Microphone disconnected.');
      const ctx=this.input=new AudioContext({sampleRate:16000});
      await ctx.audioWorklet.addModule('./voice-frame.js');
      if(this.input!==ctx)return;
      await ctx.resume();
      if(this.input!==ctx)return;
      const node=this.node=new AudioWorkletNode(ctx,'maya-frame',{numberOfOutputs:0});
      node.onprocessorerror=()=>this.stop('Audio capture failed. Reopen voice and try again.');
      this.armIdle();
      node.port.onmessage=({data})=>{
        if(this.node!==node)return;
        if(data instanceof Uint8Array){
          const samples=new Int16Array(data.buffer,data.byteOffset,data.byteLength/2);
          let energy=0;
          for(const x of samples)energy+=x*x;
          const rms=Math.sqrt(energy/samples.length);
          if(!this.queued && rms>160)this.armIdle();
          if(this.duplex)this.detectVoice(samples,rms);
        }
        if(this.cancelFallback)return;
        if(++this.pending>25){this.stop('Audio transfer stalled. Please retry.');return}
        void window.maya.live('audio',this.id,data).then(ok=>{
          this.pending--;
          if(!ok && this.node===node)this.stop('Audio connection ended. Try again.');
        }).catch(()=>this.stop('Audio transfer failed.'));
      };
      ctx.createMediaStreamSource(stream).connect(node);
      if(this.cue && this.output){
        this.cue=false;
        const out=this.output;
        const signal=out.createOscillator(),gain=out.createGain();
        signal.frequency.value=740;
        gain.gain.value=.035;
        gain.gain.linearRampToValueAtTime(0,out.currentTime+.14);
        signal.connect(gain);gain.connect(out.destination);
        signal.start();signal.stop(out.currentTime+.15);
      }
      this.update(this.waitingText?'Thinking with mic on':'Listening',false);
    }catch(e){if(this.permitted&&captureId===this.captureId)this.stop(this.stream?'Audio processing unavailable. Check the installation and restart.':micError(e))}
  }
  private release(){
    this.captureId++;
    clearTimeout(this.idle);
    if(this.node){this.node.port.close();this.node.disconnect();this.node=undefined}
    this.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});
    this.stream=undefined;
    void this.input?.close().catch(()=>{});
    this.input=undefined;
    if(this.permitted)void window.maya.microphone(false).catch(()=>{});
    this.permitted=false;
  }
  private play(data:string,rate:number){
    if(this.duplex){
      clearTimeout(this.idle);
      this.boundary=false;
    }else this.release();
    const ctx=this.output!;
    if(this.next-ctx.currentTime>60)throw Error();
    if(!this.queued)this.rebuilt=false;
    const samples=decode(data);
    const buffer=ctx.createBuffer(1,samples.length,rate);
    buffer.getChannelData(0).set(samples);
    this.schedule(buffer,0,samples.some(value=>Math.abs(value)>.0005));
  }
  private schedule(buffer:AudioBuffer,offset:number,voiced:boolean){
    const ctx=this.output!;
    clearTimeout(this.gap);
    const src=ctx.createBufferSource();
    src.buffer=buffer;
    src.connect(ctx.destination);
    this.next=Math.max(this.next,ctx.currentTime+(this.queued ? .005:this.lead));
    this.sources.set(src,{buffer,start:this.next,offset,voiced});
    this.queued=this.sources.size;
    src.onended=()=>this.retire(src);
    src.start(this.next,offset);
    this.next+=buffer.duration-offset;
    stats.bufferMs=Math.round((this.next-ctx.currentTime)*1000);
    if(!this.monitor){
      this.lastClock=ctx.currentTime;
      this.stalled=0;
      this.monitor=setInterval(()=>this.checkOutput(),200);
      this.label(ctx.state&&ctx.state!=='running'?'Restoring audio':voiced?'Speaking':'Waiting for speech');
    }
  }
  private label(value:string){
    if(this.playbackLabel===value)return;
    this.playbackLabel=value;
    this.update(value,false);
  }
  private retire(src:AudioBufferSourceNode){
    if(!this.sources.delete(src))return;
    src.onended=null;
    src.disconnect();
    this.queued=this.sources.size;
    if(this.queued)return;
    clearInterval(this.monitor);
    this.monitor=undefined;
    this.playbackLabel='';
    this.rebuilt=false;
    stats.bufferMs=0;
    if(this.afterGreeting){this.afterGreeting=false;void this.capture()}
    else if(this.duplex&&this.boundary)this.listening();
    else if(this.done)void this.finish();
    else {
      // A late turn boundary must not leave the avatar talking in silence.
      this.gap=setTimeout(()=>{
        if(this.closed||this.queued)return;
        if(this.duplex&&(this.stream||this.muted))this.listening();
        else this.update(this.caption.trim()||'Thinking',false);
      },300);
    }
  }
  private checkOutput(){
    const ctx=this.output;
    if(this.closed||!ctx||!this.queued)return;
    const now=ctx.currentTime;
    stats.bufferMs=Math.max(0,Math.round((this.next-now)*1000));
    if(now>this.lastClock){
      this.lastClock=now;
      this.stalled=0;
      // A device change can lose an ended callback. Use the audio clock,
      // never wall time, to decide which samples actually finished.
      for(const [src,part] of this.sources){
        if(now<part.start+part.buffer.duration-part.offset+.12)break;
        this.retire(src);
      }
      if(!this.queued)return;
      const active=Array.from(this.sources.values()).find(p=>now<p.start+p.buffer.duration-p.offset);
      this.label(active?.voiced?'Speaking':'Waiting for speech');
      return;
    }
    this.stalled++;
    if(this.stalled===1){
      this.label('Restoring audio');
      if(ctx.state!=='closed')void ctx.resume().catch(()=>{});
    }
    if(this.stalled<6)return;
    const failed='Speaker playback stalled. Check Windows sound output, then press Talk.';
    if(this.rebuilt){this.stop(failed);return}
    // Replace only the output graph. Keep the session and microphone intact.
    const pending=Array.from(this.sources.values());
    this.rebuilt=true;
    this.clearSources();
    void ctx.close().catch(()=>{});
    try{
      const out=this.output=new AudioContext();
      void out.resume().catch(()=>{});
      for(const part of pending){
        const offset=part.offset+Math.max(0,now-part.start);
        if(offset<part.buffer.duration)this.schedule(part.buffer,offset,part.voiced);
      }
      if(!this.queued)this.stop(failed);
    }catch{this.stop(failed)}
  }
  stop(reason='Disconnected.'){
    if(this.closed)return;
    this.subtitles?.('');
    this.closed=true;
    this.clearSources();
    this.unsubscribe?.();
    this.release();
    void this.output?.close().catch(()=>{});
    if(!this.local)void window.maya.live('stop',this.id).catch(()=>{});
    if(this.draft&&!['Disconnected.','Message stopped.','Voice stopped.'].includes(reason))this.restore();
    this.update(reason,true);
  }
}
