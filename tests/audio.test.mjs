import {test} from 'node:test';
import assert from 'node:assert/strict';
import {level,Capture,micError} from '../.test-output/probe.js';

test('meter floors silence and follows signal strength',()=>{
  assert.equal(level(new Float32Array(32)).percent,0);
  const normal=level(Float32Array.of(.1,-.1));
  assert.equal(normal.db,-20);
  assert.ok(normal.percent>level(Float32Array.of(.01)).percent);
  assert.equal(normal.clipping,false);
  assert.equal(level(Float32Array.of(1)).clipping,true);
});
test('permission denial and missing devices have distinct messages',()=>{
  assert.match(micError({name:'NotAllowedError'}),/Access denied/);
  assert.match(micError({name:'NotFoundError'}),/unavailable/);
});
test('cancellation stops a late input without starting audio processing',async t=>{
  const calls=[];
  const c=new Capture(async v=>{calls.push(v);return v});
  let done,stopped=false;
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{
    getUserMedia(options){
      assert.deepEqual(options,{audio:{deviceId:{exact:'usb'}},video:false});
      return new Promise(resolve=>{done=resolve});
    }
  }});
  t.after(()=>delete navigator.mediaDevices);
  const pending=c.open('usb',assert.fail,assert.fail,assert.fail);
  await Promise.resolve();
  c.stop(); c.stop();
  done({getTracks:()=>[{stop(){stopped=true}}]});
  await pending;
  assert.ok(stopped);
  assert.deepEqual(calls,[true,false]);
});
test('active input closes stream and audio context on stop',async t=>{
  const track={label:'Simulated mic',stop(){this.stopped=true}};
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
  let closed=false;
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>stream}});
  globalThis.AudioContext=class {
    createAnalyser(){return {}}
    createMediaStreamSource(){return {connect(){}}}
    async resume(){}
    async close(){closed=true}
  };
  globalThis.requestAnimationFrame=()=>1;
  globalThis.cancelAnimationFrame=()=>{};
  t.after(()=>{delete navigator.mediaDevices;delete globalThis.AudioContext;delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame});
  const c=new Capture(async v=>v);
  await c.open('',label=>assert.equal(label,track.label),assert.fail,assert.fail);
  c.stop();
  assert.ok(track.stopped && closed);
});
import {SpeakerTest,outputs,speakerError} from '../.test-output/probe.js';

function fakeOutput(t,route){
  const notes=[],levels=[];
  let closed=0;
  globalThis.window={setTimeout,clearTimeout};
  globalThis.AudioContext=class {
    currentTime=0;
    setSinkId=route;
    async resume(){}
    async close(){closed++}
    createGain(){return {gain:{setTargetAtTime(v){levels.push(v)},setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}}}
    createOscillator(){
      const tone={frequency:{},connect(){},start(time){this.time=time},stop(){}};
      notes.push(tone);
      return tone;
    }
  };
  const test=new SpeakerTest();
  t.after(()=>{test.stop();delete globalThis.AudioContext;delete globalThis.window});
  return {test,notes,levels,closed:()=>closed};
}

test('output picker excludes microphones, hidden IDs and duplicate default',()=>{
  const device={kind:'audiooutput',deviceId:'usb'};
  assert.deepEqual(outputs([device,{...device,deviceId:''},{...device,deviceId:'default'},{kind:'audioinput',deviceId:'mic'}]),[device]);
});
test('default plays three rising notes, supports live volume and closes once',async t=>{
  const {test,notes,levels,closed}=fakeOutput(t,assert.fail);
  let result;
  await test.play('',30,msg=>result=msg);
  assert.deepEqual(notes.map(n=>n.frequency.value),[440,554.37,659.25]);
  assert.ok(notes[0].time<notes[1].time && notes[1].time<notes[2].time);
  test.setVolume(120);test.setVolume(-2);
  assert.deepEqual(levels,[0.045,0.15,0]);
  notes[2].onended();test.stop();
  assert.match(result,/finished/);
  assert.equal(closed(),1);
});
test('explicit output failure never plays through default',async t=>{
  const {test,notes,closed}=fakeOutput(t,async id=>{assert.equal(id,'usb');throw {name:'NotFoundError'}});
  let result;
  await test.play('usb',30,msg=>result=msg);
  assert.match(result,/disconnected/);
  assert.equal(notes.length,0);
  assert.equal(closed(),1);
  assert.match(speakerError({name:'NotAllowedError'}),/denied/);
});
test('stop while routing prevents late playback',async t=>{
  let resolve;
  const {test,notes,closed}=fakeOutput(t,()=>new Promise(r=>resolve=r));
  const pending=test.play('usb',30,assert.fail);
  test.stop();resolve();await pending;
  assert.equal(notes.length,0);
  assert.equal(closed(),1);
});
test('manual stop ignores stale completion',async t=>{
  const {test,notes,closed}=fakeOutput(t,async()=>{});
  await test.play('usb',25,assert.fail);
  test.stop();notes[2].onended();
  assert.equal(closed(),1);
});

test('local speech detector rejects DC, isolated clicks and muted input, signals once per phrase',async t=>{
 const {Exchange}=await import('../.test-output/probe.js');
 const old=globalThis.window,events=[];
 globalThis.window={maya:{live:async op=>{events.push(op);return true}}};
 t.after(()=>{globalThis.window=old});
 const x=new Exchange(()=>{});
 const wave=Int16Array.from({length:640},(_,i)=>Math.round(550*Math.sin(i*.11)));
 const silent=new Int16Array(640);
 const quiet=()=>{for(let i=0;i<6;i++)x.detectVoice(silent,0)};
 for(let i=0;i<8;i++)x.detectVoice(new Int16Array(640).fill(600),600);
 x.detectVoice(wave,390);quiet();
 x.muted=true;for(let i=0;i<6;i++)x.detectVoice(wave,390);
 assert.deepEqual(events,[]);
 x.muted=false;for(let i=0;i<9;i++)x.detectVoice(wave,390);
 assert.deepEqual(events,['speechStart']);
 quiet();for(let i=0;i<4;i++)x.detectVoice(wave,390);
 assert.equal(events.length,2);
});
