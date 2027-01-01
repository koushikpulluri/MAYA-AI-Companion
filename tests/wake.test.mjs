import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {trainingExample,distance,matches,Segmenter,WakeInput} from '../.test-output/probe.js';
import {validWake,wakeStore} from '../dist/desktop/wake.cjs';

function phrase(tones,amplitude=3500){
  const detector=new Segmenter();
  for(const freq of tones){
    for(let i=0;i<5;i++)detector.push(Int16Array.from({length:640},(_,j)=>amplitude*Math.sin(2*Math.PI*freq*j/16000)));
  }
  let result;
  for(let i=0;i<8;i++)result=detector.push(new Int16Array(640));
  return result;
}
const sample=phrase([430,740,310]);
const bank=[sample,sample,sample];
test('local pattern accepts level changes and rejects unrelated sounds',()=>{
  assert.ok(matches(phrase([430,740,310],1800),bank,50));
  assert.ok(!matches(phrase([1280,1760,3400]),bank,50));
  assert.equal(distance(sample,sample),0);
  assert.ok(!matches(sample,[sample],100));
});
test('short sounds, silence and continuous noise do not activate',()=>{
  assert.equal(phrase([]),undefined);
  assert.equal(phrase([440]),undefined);
  assert.equal(phrase(Array(30).fill(440)),undefined);
});
test('sensitivity changes acceptance of a borderline pattern',()=>{
  const a=Array.from({length:20},()=>Array(12).fill(0));
  const b=a.map(row=>row.map(()=>.18));
  assert.equal(matches(a,[b,b,b],0),false);
  assert.equal(matches(a,[b,b,b],100),true);
});
test('wake settings validate, encrypt, reload and delete without storing PCM',t=>{
  const folder=mkdtempSync(join(tmpdir(),'maya-wake-'));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  const cipher={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()};
  const store=wakeStore(folder,cipher);
  const config={phrase:'Hey Maya',sensitivity:50,templates:bank};
  assert.equal(store(),null);
  store(config);
  assert.ok(!readFileSync(join(folder,'wake.bin')).includes('Hey Maya'));
  assert.deepEqual(wakeStore(folder,cipher)(),JSON.parse(JSON.stringify(config)));
  for(const patch of [{sensitivity:101},{templates:[]},{phrase:' '},{audio:'raw'},{templates:[[[Infinity]]]}]){
    assert.equal(validWake({...config,...patch}),false);
    assert.throws(()=>store({...config,...patch}));
  }
  cipher.isEncryptionAvailable=()=>false;
  assert.throws(()=>store(config));
  store(null);
  assert.ok(!existsSync(join(folder,'wake.bin')));
});
test('standby cancelled during OS permission request discards late microphone grant',async t=>{
  const calls=[];
  let grant,stopped=0;
  globalThis.window={maya:{microphone:async v=>{calls.push(v);return v},live:assert.fail}};
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{
    getUserMedia:()=>new Promise(resolve=>grant=resolve)
  }});
  t.after(()=>{delete globalThis.window;delete navigator.mediaDevices});
  const input=new WakeInput();
  const pending=input.open(assert.fail,assert.fail,assert.fail);
  await Promise.resolve();
  input.stop();input.stop();
  grant({getTracks:()=>[{stop(){stopped++}}]});
  await pending;
  assert.equal(stopped,1);
  assert.deepEqual(calls,[true,false]);
});

function take(tones,level=3500){
  return tones.flatMap(freq=>Array.from({length:5},()=>Int16Array.from({length:640},(_,j)=>level*Math.sin(2*Math.PI*freq*j/16000))));
}
const pause=take([0,0]);
test('training ignores silence, a click and steady room noise',()=>{
  assert.equal(trainingExample(pause),undefined);
  assert.equal(trainingExample([...pause,take([400])[0],...pause]),undefined);
  assert.equal(trainingExample(take(Array(20).fill(400))),undefined);
});
test('training favors the phrase over an earlier quieter sound',()=>{
  const frames=[...take([900,940],450),...pause,...take([430,740,310]),...pause];
  assert.ok(matches(trainingExample(frames),bank,50));
});
test('manual finish accepts speech without waiting for auto-stop and rejects long noise',()=>{
  assert.ok(matches(trainingExample([...pause,...take([430,740,310])]),bank,50));
  assert.equal(trainingExample([...pause,...take(Array(22).fill(500)),...pause]),undefined);
});
