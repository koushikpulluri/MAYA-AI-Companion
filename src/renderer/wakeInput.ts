import {Segmenter,trainingExample,type Pattern} from './detector';
import {micError} from './audio';

// Local-only input. No access to the the online service session or outgoing audio channel.
export class WakeInput{
  private frames:Int16Array[]=[];
  finishExample(){
    const sample=trainingExample(this.frames);
    this.stop();
    return sample;
  }
  private closed=false;
  private ctx?:AudioContext;
  private stream?:MediaStream;
  private node?:AudioWorkletNode;
  private timer?:ReturnType<typeof setTimeout>;
  async open(onSample:(pattern:Pattern)=>void,ready:()=>void,fail:(reason:string)=>void,training=false,manual=false){
    const stop=(s:string)=>{if(!this.closed){this.stop();fail(s)}};
    try{
      const permitted=await window.maya.microphone(true);
      if(this.closed)return;
      if(!permitted)throw new DOMException('Denied','NotAllowedError');
      const stream=await navigator.mediaDevices.getUserMedia({audio:{
        channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true
      },video:false});
      if(this.closed){stream.getTracks().forEach(t=>t.stop());return}
      this.stream=stream;
      stream.getAudioTracks()[0]!.onended=()=>stop('Wake microphone disconnected.');
      const ctx=this.ctx=new AudioContext({sampleRate:16000});
      await ctx.audioWorklet.addModule('./voice-frame.js');
      if(this.closed)return;
      await ctx.resume();
      if(this.closed)return;
      const node=this.node=new AudioWorkletNode(ctx,'maya-frame',{numberOfOutputs:0});
      const detector=new Segmenter();
      node.port.onmessage=({data})=>{
        if(this.closed)return;
        const pcm=new Int16Array(data.buffer,data.byteOffset,640);
        if(manual){
          if(this.frames.length<500)this.frames.push(pcm.slice());
          return;
        }
        const sample=detector.push(pcm);
        if(sample)onSample(sample);
      };
      node.onprocessorerror=()=>stop('Local wake detector stopped. Check your audio device.');
      ctx.createMediaStreamSource(stream).connect(node);
      if(training)this.timer=setTimeout(()=>stop('Timed out. Try a quieter room and pause after the phrase.'),20000);
      ready();
    }catch(e){stop(micError(e))}
  }
  stop(){
    if(this.closed)return;
    this.closed=true;this.frames=[];
    clearTimeout(this.timer);
    this.node?.port.close();
    this.node?.disconnect();
    this.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});
    void this.ctx?.close().catch(()=>{});
    void window.maya.microphone(false).catch(()=>{});
  }
}
