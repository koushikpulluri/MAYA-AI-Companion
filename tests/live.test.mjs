import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {LiveConnection,classify} from '../dist/desktop/live.cjs';
import {Exchange,decode,cached,usage,clearProfileState} from '../.test-output/probe.js';

function socket(t,choice,language,continuous,duplex){
  const messages=[],events=[];
  const ws={readyState:1,bufferedAmount:0,send:v=>messages.push(JSON.parse(v)),close(){this.closed=true}};
  const client=new LiveConnection(e=>events.push(e),url=>{
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com');
    return ws;
  });
  t.after(()=>client.stop());
  client.start('fake-only',choice,language,continuous,duplex);
  ws.onopen();
  return {client,ws,messages,events,receive:v=>ws.onmessage({data:new TextEncoder().encode(JSON.stringify(v)).buffer})};
}
test('setup precedes PCM input and a complete audio response closes the connection',t=>{
  const {client,ws,messages,events,receive}=socket(t);
  assert.equal(messages[0].setup.model,'models/gemini-live-1');
  assert.equal(client.input(new Uint8Array(2)),false);
  receive({setupComplete:{}});
  assert.equal(client.input(new Uint8Array(3)),false);
  assert.equal(client.input(new Uint8Array(4098)),false);
  assert.equal(client.input(Uint8Array.of(0,1)),true);
  assert.deepEqual(messages[1],{realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:'AAE='}}});
  receive({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:'AAE='}}]},turnComplete:true}});
  assert.deepEqual(events,[{kind:'ready'},{kind:'audio',data:'AAE=',rate:24000},{kind:'done'}]);
  assert.ok(ws.closed);
  assert.equal(client.input(new Uint8Array(2)),false);
});
test('quota failure is sanitized and late events ignored',t=>{
  const {ws,receive,events}=socket(t);
  ws.onclose({reason:'quota exceeded fake-secret'});
  receive({setupComplete:{}});
  assert.equal(events.length,1);
  assert.match(events[0].message,/quota/);
  assert.doesNotMatch(JSON.stringify(events),/fake-secret/);
});
test('network congestion stops capture requests',t=>{
  const {client,ws,receive,events}=socket(t);
  receive({setupComplete:{}});
  ws.bufferedAmount=200000;
  assert.equal(client.input(new Uint8Array(2)),false);
  assert.equal(events.at(-1).kind,'error');
  assert.ok(ws.closed);
});
test('worklet converts five frames into 40 ms of signed little-endian PCM',()=>{
  let Processor;
  const frames=[];
  runInNewContext(readFileSync('dist/voice-frame.js','utf8'),{
    AudioWorkletProcessor:class{port={postMessage:b=>frames.push(Buffer.from(b))}},
    registerProcessor:(name,C)=>{assert.equal(name,'maya-frame');Processor=C}
  });
  const node=new Processor();
  for(const v of [-1,0,.5,1,0])node.process([[new Float32Array(128).fill(v)]]);
  assert.equal(frames.length,1);
  assert.equal(frames[0].length,1280);
  const samples=decode(frames[0].toString('base64'));
  assert.equal(samples[0],-1);
  assert.equal(samples[256],.5);
  assert.equal(samples[384],32767/32768);
  assert.throws(()=>decode('AQ=='));
});

const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function exchange(t,delayed=false,preview,continuous,profile="test",duplex=false){
  const ops=[],states=[],sounds=[],permissions=[];
  let callback,id,grant,stopped=0;
  const stream={getTracks:()=>[{stop(){stopped++}}],getAudioTracks:()=>[{}]};
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{
    getUserMedia:()=>delayed?new Promise(r=>grant=()=>r(stream)):Promise.resolve(stream)
  }});
  globalThis.window={maya:{
    listen:f=>{callback=f;return ()=>{}},
    microphone:async active=>{permissions.push(active);return active},
    live:async(op,token)=>{ops.push(op);id=token;return true}
  }};
  globalThis.AudioWorkletNode=class{port={close(){}};disconnect(){}};
  globalThis.AudioContext=class{
    currentTime=0;
    audioWorklet={addModule:async()=>{}};
    async resume(){}
    async close(){}
    createMediaStreamSource(){return {connect(){}}}
    createBuffer(_,n,rate){return {duration:n/rate,getChannelData:()=>new Float32Array(n)}}
    createBufferSource(){const src={stop(){this.stopped=true},disconnect(){},connect(){},start(time){this.time=time}};sounds.push(src);return src}
  };
  const call=new Exchange((s,end)=>states.push([s,end]));
  t.after(()=>{call.stop();delete navigator.mediaDevices;delete globalThis.window;delete globalThis.AudioContext;delete globalThis.AudioWorkletNode});
  await call.start(profile,preview,continuous,duplex);
  callback(id,{kind:'ready'});await tick();
  return {call,states,ops,sounds,permissions,grant,stopped:()=>stopped,send:event=>callback(id,event)};
}
test('disconnect cancels a late microphone grant',async t=>{
  const x=await exchange(t,true);
  x.call.stop();x.grant();await tick();
  assert.equal(x.stopped(),1);
  assert.deepEqual(x.ops,['start','stop']);
  assert.equal(x.states.some(s=>s[0]==='Listening'),false);
});
test('reply releases input, schedules chunks in order and waits for playback to finish',async t=>{
  const x=await exchange(t);
  assert.equal(x.states.at(-1)[0],'Listening');
  for(let i=0;i<2;i++)x.send({kind:'audio',data:'AAE=',rate:24000});
  assert.equal(x.stopped(),1);
  assert.ok(x.sounds[1].time>x.sounds[0].time);
  x.send({kind:'done'});
  x.sounds[0].onended();
  assert.equal(x.states.at(-1)[0],'Speaking');
  x.sounds[1].onended();
  assert.equal(x.states.at(-1)[1],true);
});
test('stop during reply prevents late playback',async t=>{
  const x=await exchange(t);
  const audio={kind:'audio',data:'AAE=',rate:24000};
  x.send(audio);x.call.stop();x.send(audio);
  assert.equal(x.sounds.length,1);
  assert.equal(x.stopped(),1);
});

const pick={voice:'Leda',style:'Soft and bright',personality:'Cute and playful'};
test('default retains original setup and saved choice applies to normal voice',t=>{
  const old=socket(t).messages[0].setup;
  assert.equal(old.generationConfig.speechConfig,undefined);
  const custom=socket(t,pick).messages[0].setup;
  assert.equal(custom.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,'Leda');
  assert.match(custom.systemInstruction.parts[0].text,/youthful adult/);
  assert.match(custom.systemInstruction.parts[0].text,/sweet/);
});
test('preview sends a single fixed text only after setup and blocks audio input',t=>{
  for(const lang of ['English','Telugu','Tenglish']){
    const {client,receive,messages,events}=socket(t,pick,lang);
    assert.equal(messages.length,1);
    receive({setupComplete:{}});
    receive({setupComplete:{}});
    assert.equal(events.length,0);
    assert.equal(client.input(new Uint8Array(2)),false);
    assert.equal(messages.length,2);
    assert.match(messages[1].realtimeInput.text,lang==='English'?/learn today/:/[\u0C00-\u0C7F]/);
    receive({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAE='}}]},turnComplete:true}});
    assert.deepEqual(events.map(e=>e.kind),['audio','done']);
  }
});
test('preview renderer never requests microphone access even on unexpected ready',async t=>{
  const x=await exchange(t,false,{choice:pick,language:'English'});
  assert.deepEqual(x.ops,['preview']);
  assert.deepEqual(x.permissions,[]);
  x.send({kind:'audio',data:'AAE=',rate:24000});
  x.call.stop();
  assert.deepEqual(x.permissions,[]);
  assert.deepEqual(x.ops,['preview','stop']);
});

test('three turns use one setup and reject audio during replies',t=>{
  const {client,ws,messages,events,receive}=socket(t,pick,undefined,true);
  receive({setupComplete:{}});
  for(let n=0;n<3;n++){
    assert.equal(client.input(new Uint8Array(2)),true);
    receive({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAE='}}]}}});
    assert.equal(client.input(new Uint8Array(2)),false);
    assert.equal(client.resume(),false);
    receive({serverContent:{turnComplete:true}});
    assert.equal(events.at(-1).kind,'turn');
    assert.equal(client.resume(),true);
    assert.equal(client.resume(),false);
  }
  assert.equal(messages.filter(m=>m.setup).length,1);
  assert.equal(messages.filter(m=>m.realtimeInput?.audioStreamEnd).length,3);
  assert.ok(!ws.closed);
  client.stop();
  assert.equal(client.resume(),false);
});
test('continuous listening resumes only after all queued audio ends',async t=>{
  const x=await exchange(t,false,undefined,true);
  x.send({kind:'audio',data:'AAE=',rate:24000});
  x.send({kind:'turn'});
  assert.deepEqual(x.permissions,[true,false]);
  x.sounds[0].onended();await tick();
  assert.deepEqual(x.permissions,[true,false,true]);
  assert.deepEqual(x.ops,['continuous','resume']);
  x.call.stop();
  assert.equal(x.stopped(),2);
});
test('stopping before playback drains never reopens input',async t=>{
  const x=await exchange(t,false,undefined,true);
  x.send({kind:'audio',data:'AAE=',rate:24000});
  x.send({kind:'turn'});
  const late=x.sounds[0].onended;x.call.stop();assert.equal(x.sounds[0].onended,null);late();await tick();
  assert.deepEqual(x.permissions,[true,false]);
});
test('completed previews replay locally without a socket or mic, partial clips do not',async t=>{
  const p={language:'Telugu',choice:pick};
  const x=await exchange(t,false,p);
  x.send({kind:'audio',data:'AAE=',rate:24000});
  assert.equal(cached('test',p),false);
  x.send({kind:'done'});x.sounds[0].onended();
  assert.equal(cached('test',p),true);
  assert.equal(cached('test',{...p,language:'English'}),false);
  assert.equal(cached('other',p),false);
  const before=usage('test').attempts;
  const replay=new Exchange(()=>{});
  await replay.start('test',p);
  x.sounds[1].onended();
  assert.equal(usage('test').attempts,before);
  assert.deepEqual(x.ops,['preview','stop']);
  assert.deepEqual(x.permissions,[]);
});
test('quota, transient failures and access errors have distinct safe messages',()=>{
  const daily=classify('429 RequestsPerDay');
  assert.match(daily.message,/Daily/);
  assert.ok(daily.wait>0 && daily.wait<=90000);
  const minute=classify('{"code":429,"quotaId":"RequestsPerMinute","retryDelay":"8.5s"}');
  assert.equal(minute.wait,9);assert.match(minute.message,/minute/);
  assert.match(classify('503').message,/temporarily/);
  assert.match(classify('409').message,/conflict/);
  assert.match(classify('403').message,/denied/);
  assert.doesNotMatch(classify('429').message,/Daily Gemini limit reached/);
});
test('cooldown prevents immediate reconnect or preview attempt',async t=>{
  const x=await exchange(t,false,undefined,false,'limited');
  x.send({kind:'error',message:'quota',wait:45});
  const before=usage('limited').attempts;
  const retry=new Exchange(()=>{});
  await retry.start('limited',{choice:pick,language:'English'});
  assert.equal(usage('limited').attempts,before);
  assert.ok(usage('limited').wait>0);
  clearProfileState('limited');
  assert.equal(usage('limited').wait,0);
});

test('barge-in sends microphone frames during speech and recovers on same socket',t=>{
  const {client,messages,receive,events}=socket(t,pick,undefined,true,true);
  receive({setupComplete:{}});
  receive({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAE='}}]}}});
  assert.equal(client.input(new Uint8Array(2)),true);
  receive({serverContent:{interrupted:true}});
  receive({serverContent:{turnComplete:true}});
  assert.deepEqual(events.map(e=>e.kind),['ready','audio','interrupted','boundary']);
  assert.equal(messages.length,2);
  assert.equal(client.input(new Uint8Array(2)),true);
});
test('interruption clears every source without releasing input or reconnecting',async t=>{
  const x=await exchange(t,false,undefined,true,'handsfree',true);
  const frame={kind:'audio',data:'AAE=',rate:24000};
  x.send(frame);x.send(frame);
  x.send({kind:'interrupted'});
  assert.ok(x.sounds.every(s=>s.stopped));
  assert.equal(x.states.at(-1)[0],'Listening');
  x.send(frame);x.send({kind:'boundary'});x.sounds[2].onended();
  assert.deepEqual(x.ops,['duplex']);
  assert.deepEqual(x.permissions,[true]);
  x.call.stop();
  assert.equal(x.stopped(),1);
});
test('stalled speaker resumes on same session without reopening microphone',async t=>{
 const x=await exchange(t,false,undefined,true,'recover',true);
 let resumes=0;
 x.call.output.resume=async()=>{resumes++};
 x.send({kind:'audio',data:'AAE=',rate:24000});
 x.send({kind:'boundary'});
 x.call.checkOutput();
 assert.equal(resumes,1);assert.equal(x.states.at(-1)[0],'Restoring audio');
 x.call.output.currentTime=.01;x.call.checkOutput();
 assert.equal(x.states.at(-1)[0],'Speaking');
 x.sounds[0].onended();
 assert.equal(x.states.at(-1)[0],'Listening');
 assert.deepEqual(x.ops,['duplex']);assert.deepEqual(x.permissions,[true]);
});
test('frozen clock rebuilds once and preserves remaining audio and late callback safety',async t=>{
 const x=await exchange(t,false,undefined,true,'frozen',true);
 const chunk={kind:'audio',data:Buffer.alloc(48000,1).toString('base64'),rate:24000};
 x.send(chunk);x.send(chunk);x.send({kind:'boundary'});
 const old=x.call.output,stale=x.sounds[0].onended;
 old.currentTime=.525;x.call.checkOutput();
 for(let i=0;i<6;i++)x.call.checkOutput();
 assert.notEqual(x.call.output,old);assert.equal(x.sounds.length,4);
 assert.ok(Math.abs(x.sounds[3].time-.525)<.001);
 stale();assert.equal(x.call.queued,2);
 x.sounds[2].onended();x.sounds[3].onended();
 assert.equal(x.states.at(-1)[0],'Listening');assert.deepEqual(x.ops,['duplex']);
});
test('missing ended event does not trap continuous speaker or replay completed audio',async t=>{
 const x=await exchange(t,false,undefined,true,'lost-ended');
 x.send({kind:'audio',data:'AAE=',rate:24000});x.send({kind:'turn'});
 x.call.output.currentTime=1;x.call.checkOutput();await tick();
 assert.equal(x.states.at(-1)[0],'Listening');
 assert.deepEqual(x.ops,['continuous','resume']);assert.equal(x.sounds.length,1);
});
test('permanently stalled speaker stops safely without looping reconnects',async t=>{
 const x=await exchange(t,false,undefined,true,'broken',true);
 x.send({kind:'audio',data:'AAE=',rate:24000});
 for(let i=0;i<15;i++)x.call.checkOutput();
 assert.match(x.states.at(-1)[0],/Speaker playback stalled/);
 assert.deepEqual(x.ops,['duplex','stop']);assert.equal(x.stopped(),1);
});
test('silence and late turn boundaries clear speaking state',async t=>{
 const x=await exchange(t,false,undefined,true,'gap',true);
 x.send({kind:'audio',data:'AAA=',rate:24000});
 assert.equal(x.states.at(-1)[0],'Waiting for speech');
 x.sounds[0].onended();
 x.send({kind:'audio',data:'AAE=',rate:24000});x.sounds[1].onended();
 await new Promise(r=>setTimeout(r,380));
 assert.equal(x.states.at(-1)[0],'Listening');
 x.send({kind:'audio',data:'AAE=',rate:24000});assert.equal(x.states.at(-1)[0],'Speaking');
 x.send({kind:'interrupted'});assert.equal(x.call.monitor,undefined);
});
test('keyboard waits for setup, sends once without greeting or mic and receives caption',t=>{
 const {client,ws,messages,events,receive}=socket(t);
 client.start('dummy',undefined,undefined,false,false,undefined,['My name is Sam'],false,true,' Hey Maya ');
 ws.onopen();
 assert.deepEqual(messages.at(-1).setup.outputAudioTranscription,{});
 receive({setupComplete:{}});receive({setupComplete:{}});
 assert.deepEqual(messages.filter(x=>x.realtimeInput),[{realtimeInput:{text:'Hey Maya'}}]);
 assert.equal(client.input(new Uint8Array(2)),false);
 assert.equal(client.text('repeat'),false);
 receive({serverContent:{outputTranscription:{text:'Hello'},modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAE='}}]},turnComplete:true}});
 assert.deepEqual(events.map(e=>e.kind),['caption','audio','done']);
});
test('keyboard joins current duplex turn and rejects duplicates or invalid input',t=>{
 const {client,messages,receive}=socket(t,pick,undefined,true,true);
 assert.equal(client.text('early'),false);
 receive({setupComplete:{}});
 for(const bad of [null,'   ','x'.repeat(2001),{},'\0'])assert.equal(client.text(bad),false);
 assert.ok(client.text('Hello'));assert.equal(client.text('Hello'),false);
 receive({serverContent:{turnComplete:true}});
 assert.ok(client.text('second'));
 assert.equal(messages.filter(x=>x.setup).length,1);
 assert.deepEqual(messages.slice(1).map(x=>x.realtimeInput.text),['Hello','second']);
});
test('preview disallows typed follow-up',t=>{
 const {client,receive}=socket(t,pick,'English');
 receive({setupComplete:{}});
 assert.equal(client.text('unwanted'),false);
});

test('switching releases audio before restarting capture without a new renderer session',async t=>{
  const x=await exchange(t,false,undefined,true,'route',true);
  x.send({kind:'audio',data:'AAE=',rate:24000});
  x.send({kind:'switching'});
  assert.equal(x.stopped(),1);
  assert.ok(x.sounds[0].stopped);
  x.send({kind:'ready'});await tick();
  assert.deepEqual(x.permissions,[true,false,true]);
  assert.deepEqual(x.ops,['duplex']);
  assert.equal(x.states.at(-1)[0],'Listening');
});
test('unknown quota does not claim daily limit',()=>{
  const err=classify('429 quota exceeded. Please retry in 12.3s');
  assert.equal(err.wait,13);
  assert.doesNotMatch(err.message,/daily|midnight/i);
});

test('stalled Talk with mic off accepts a typed interruption and returns to listening',async t=>{
 const x=await exchange(t,false,undefined,true,'stalled');
 x.send({kind:'audio',data:'AAE=',rate:24000});
 x.sounds[0].onended();
 await new Promise(resolve=>setTimeout(resolve,360));
 assert.equal(x.states.at(-1)[0],'Thinking');
 assert.equal(await x.call.sendText('hey maya'),true);
 x.send({kind:'switching',reason:'replace'});
 x.send({kind:'submitted'});
 x.send({kind:'audio',data:'AAE=',rate:24000});
 x.send({kind:'turn'});x.sounds[1].onended();await tick();
 assert.equal(x.states.at(-1)[0],'Listening');
 assert.ok(await x.call.sendText('follow up'));
 assert.deepEqual(x.ops,['continuous','text','resume','text']);
});
test('late audio grows the playback buffer and a new text cuts queued samples',async t=>{
 const x=await exchange(t,false,undefined,true,'buffer');
 x.send({kind:'audio',data:'AAE=',rate:24000});
 x.sounds[0].onended();x.call.output.currentTime=2;
 x.send({kind:'audio',data:'AAE=',rate:24000});
 assert.ok(x.sounds[1].time-2>x.sounds[0].time);
 assert.ok(await x.call.sendText('new question'));
 assert.ok(x.sounds[1].stopped);
});

test('speech cuts playback before server boundary and ignores residual audio',async t=>{
 const x=await exchange(t,false,undefined,true,'early',true);
 const chunk={kind:'audio',data:'AAE=',rate:24000};
 x.send(chunk);
 // 40 ms of voiced harmonics. A constant offset is silence for the local detector.
 const loud=new Uint8Array(Int16Array.from({length:640},(_,i)=>900*Math.sin(i*.085)+290*Math.sin(i*.17)).buffer);
 for(let i=0;i<3;i++)x.call.node.port.onmessage({data:loud});
 await tick();
 assert.ok(x.sounds[0].stopped);
 assert.equal(x.stopped(),0);
 x.send(chunk);assert.equal(x.sounds.length,1);
 x.send({kind:'interrupted'});x.send(chunk);assert.equal(x.sounds.length,2);
});
test('muting releases input while output continues and unmute keeps the call',async t=>{
 const x=await exchange(t,false,undefined,true,'mute',true);
 x.send({kind:'audio',data:'AAE=',rate:24000});
 x.call.mute(true);assert.equal(x.stopped(),1);assert.ok(!x.sounds[0].stopped);
 x.send({kind:'boundary'});x.sounds[0].onended();
 assert.equal(x.states.at(-1)[0],'Muted');
 x.call.mute(false);await tick();
 assert.deepEqual(x.permissions,[true,false,true]);assert.deepEqual(x.ops,['duplex']);
 assert.equal(x.states.at(-1)[0],'Listening');
});
test('voice subtitles combine fragments and reset between replies',async t=>{
 const x=await exchange(t,false,undefined,true,'sub',true),lines=[];
 x.call.subtitles=v=>lines.push(v);
 x.send({kind:'caption',text:'Hi'});x.send({kind:'caption',text:' there'});
 x.send({kind:'boundary'});x.send({kind:'caption',text:'Next'});
 assert.deepEqual(lines,['Hi','Hi there','','Next']);
 x.send({kind:'interrupted'});assert.equal(lines.at(-1),'');
});

test('silent fallback releases the previous mic, speaks once, and listens again',async t=>{
 const x=await exchange(t,false,undefined,true);
 let line;
 globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
 t.after(()=>{delete globalThis.SpeechSynthesisUtterance});
 window.speechSynthesis={getVoices:()=>[{localService:true,lang:'en-IN'}],speak:v=>line=v,cancel(){}};
 x.send({kind:'turn',fallback:'What should I write?'});
 assert.equal(x.stopped(),1);assert.equal(line.text,'What should I write?');
 line.onend();await tick();assert.equal(x.states.at(-1)[0],'Listening');
 assert.equal(x.ops.filter(s=>s==='resume').length,1);
});
test('no Windows voice still restores listening after a silent task',async t=>{
 const x=await exchange(t,false,undefined,true);
 x.send({kind:'turn',fallback:'Please review the draft.'});await tick();
 assert.equal(x.states.at(-1)[0],'Listening');
 assert.ok(!x.ops.includes('stop'));
});
