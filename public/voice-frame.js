class VoiceFrame extends AudioWorkletProcessor {
  constructor(){
    super();
    this.samples=new Int16Array(640);
    this.offset=0;
  }
  process(inputs){
    const channel=inputs[0]?.[0];
    if(channel)for(const value of channel){
      this.samples[this.offset++]=Math.max(-32768,Math.min(32767,Math.round(value*32768)));
      if(this.offset===640){
        this.port.postMessage(new Uint8Array(this.samples.buffer));
        this.offset=0;
      }
    }
    return true;
  }
}
registerProcessor('maya-frame',VoiceFrame);
