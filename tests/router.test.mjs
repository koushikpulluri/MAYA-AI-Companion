import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LiveRouter} from '../dist/desktop/liveRouter.cjs';
import {original} from '../dist/desktop/voices.cjs';

const base={profile:'p',key:'dummy',choice:original,continuous:true,duplex:true,memories:[],stay:true,natural:false};
const audio={serverContent:{modelTurn:{parts:[{inlineData:{data:'AAE=',mimeType:'audio/pcm'}}]},turnComplete:true}};
function session(t,request=base){
 const events=[],sockets=[];
 const router=new LiveRouter(e=>events.push(e),()=>{
   const ws={readyState:1,bufferedAmount:0,data:[],send(v){this.data.push(JSON.parse(v))},close(){this.readyState=3},
     receive(v){this.onmessage({data:JSON.stringify(v)})}};
   sockets.push(ws);return ws;
 });
 t.after(()=>router.stop());router.start(request);
 const open=()=>{const ws=sockets.at(-1);ws.onopen();return ws};
 return {router,events,sockets,open};
}
test('quota switches models once, skips blocked model, ignores stale events',t=>{
 const {router,open,events,sockets}=session(t);
 const a=open();assert.equal(a.data[0].setup.model,'models/gemini-live-1');
 a.receive({setupComplete:{}});a.receive(audio);a.receive({error:{code:429,message:'RequestsPerDay'}});
 const b=open();assert.equal(a.readyState,3);assert.equal(b.data[0].setup.model,'models/gemini-3.8-live');
 assert.equal(events.at(-1).kind,'switching');
 b.receive({setupComplete:{}});a.receive(audio);assert.equal(events.at(-1).kind,'ready');
 b.receive(audio);assert.equal(events.at(-1).kind,'boundary');
 router.stop();router.start(base);assert.equal(open().data[0].setup.model,'models/gemini-3.8-live');
 assert.equal(sockets.length,3);
});
test('two limited models stop retries and use earlier retry window',t=>{
 const {router,open,events,sockets}=session(t);
 open().receive({error:{code:429,message:'RequestsPerDay'}});
 open().receive({error:{code:429,retryDelay:'8s'}});
 assert.equal(events.length,1);assert.equal(events[0].kind,'error');
 assert.ok(events[0].wait<=8);assert.doesNotMatch(events[0].message,/midnight/);
 router.start(base);assert.equal(sockets.length,2);
});
test('auth errors never switch and never expose credentials',t=>{
 const {open,events,sockets}=session(t);
 open().receive({error:{code:403,message:'API key dummy denied'}});
 assert.equal(sockets.length,1);assert.doesNotMatch(events[0].message,/dummy/);
});
test('ten standalone typed messages use one setup, no replay and no microphone',t=>{
 const q={...base,continuous:false,duplex:false,initial:'first'};
 const {router,open,events,sockets}=session(t,q);
 const a=open();a.receive({setupComplete:{}});
 for(let i=0;i<10;i++){
   if(i)router.start({...q,initial:'next'+i});
   assert.equal(router.input(new Uint8Array(2)),false);
   a.receive(audio);assert.equal(events.at(-1).kind,'done');
 }
 assert.equal(sockets.length,1);assert.equal(a.data.length,11);
 router.start({...q,initial:'last'});a.receive({error:{code:429}});
 assert.equal(sockets.length,1);assert.equal(events.at(-1).kind,'error');
});
test('keyboard context is discarded on memory change and stop',t=>{
 const q={...base,continuous:false,duplex:false,initial:'first'};
 const {router,open,sockets}=session(t,q);
 const a=open();a.receive({setupComplete:{}});a.receive(audio);
 router.start({...q,memories:['My name is Sam']});assert.equal(sockets.length,2);assert.equal(a.readyState,3);
 router.stop();assert.equal(sockets[1].readyState,3);
});
test('hidden and regular voice turns keep the socket, compression and memory',t=>{
 const {open,sockets}=session(t,{...base,memories:['My name is Sam']});
 const ws=open();ws.receive({setupComplete:{}});
 for(let i=0;i<25;i++)ws.receive(audio);
 assert.equal(sockets.length,1);assert.equal(ws.data.length,1);
 assert.deepEqual(ws.data[0].setup.contextWindowCompression,{slidingWindow:{}});
 assert.match(ws.data[0].setup.systemInstruction.parts[0].text,/Sam/);
});

test('active Talk accepts text during a fragmented greeting, drops late packets and resumes listening',t=>{
 const {router,open,events,sockets}=session(t,{...base,duplex:false,natural:true,memories:['My name is Sam'],onInput:()=>{}});
 const a=open();a.receive({setupComplete:{}});
 a.receive({serverContent:{modelTurn:audio.serverContent.modelTurn}});
 assert.ok(router.text('hey maya'));
 assert.equal(a.readyState,3);
 const b=open();assert.ok(router.text('latest'));
 b.receive({setupComplete:{}});
 assert.deepEqual(b.data.slice(1),[{realtimeInput:{text:'latest'}}]);
 const count=events.length;a.receive(audio);assert.equal(events.length,count);
 b.receive(audio);assert.equal(events.at(-1).kind,'turn');
 assert.ok(router.text('next'));assert.equal(sockets.length,2);
 b.receive(audio);assert.ok(router.resume());
 assert.equal(router.input(new Uint8Array(2)),true);
});
test('temporary disconnect queues latest, retries once and does not replay earlier requests',async t=>{
 const {router,open,events,sockets}=session(t);
 const a=open();a.receive({setupComplete:{}});router.text('previous');
 a.onclose({code:1006,reason:''});
 assert.equal(events.at(-1).reason,'network');
 assert.ok(router.text('first'));assert.ok(router.text('last'));
 await new Promise(resolve=>setTimeout(resolve,800));
 const b=open();b.receive({setupComplete:{}});
 assert.deepEqual(b.data.slice(1),[{realtimeInput:{text:'last'}}]);
 b.onclose({code:1006,reason:''});
 assert.equal(events.at(-1).kind,'error');assert.equal(sockets.length,2);
});
test('Stop cancels scheduled reconnect and discards unsent text',async t=>{
 const {router,open,sockets}=session(t);
 open().onclose({code:1006,reason:''});router.text('cancel me');router.stop();
 await new Promise(resolve=>setTimeout(resolve,800));assert.equal(sockets.length,1);
});
test('keyboard can accept a ten-second audio gap without truncating a late reply',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {open,events}=session(t,{...base,continuous:false,duplex:false,initial:'hey'});
 const a=open();a.receive({setupComplete:{}});
 a.receive({serverContent:{modelTurn:audio.serverContent.modelTurn}});
 t.mock.timers.tick(10000);a.receive(audio);
 assert.deepEqual(events.map(e=>e.kind),['connected','submitted','audio','audio','done']);
});

test('one screenshot is sent before the question, even with buffered JPEG bytes',t=>{
 const {open,events}=session(t,{...base,continuous:false,duplex:false,initial:'Explain',image:()=>'/9j/test'});
 const ws=open(),send=ws.send.bind(ws);
 ws.send=v=>{send(v);if(ws.data.length===2)ws.bufferedAmount=300000};
 ws.receive({setupComplete:{}});ws.receive({setupComplete:{}});
 assert.deepEqual(ws.data.slice(1),[{realtimeInput:{video:{mimeType:'image/jpeg',data:'/9j/test'}}},{realtimeInput:{text:'Explain'}}]);
 assert.equal(events.at(-1).kind,'submitted');
});
test('revoking a screenshot before setup sends neither image nor question',t=>{
 const {open,events}=session(t,{...base,continuous:false,duplex:false,initial:'Look',image:()=>undefined});
 const ws=open();ws.receive({setupComplete:{}});
 assert.equal(ws.data.length,1);assert.equal(events.at(-1).kind,'error');
});
test('live video uses Talk only while ready and never starts a second connection',t=>{
 const {router,open,sockets}=session(t);
 const ws=open();assert.equal(router.frame('demo'),false);
 ws.receive({setupComplete:{}});assert.equal(router.frame('demo'),true);
 assert.equal(router.frame('demo','Read the heading'),true);
 assert.equal(router.frame('demo'),false);
 assert.equal(sockets.length,1);assert.equal(ws.data.length,4);
 router.stop();assert.equal(router.frame('demo'),false);
});
test('Gemini voice and keyboard can only propose a task when enabled',t=>{
 for(const initial of [undefined,'open calculator']){
  let offered;
  const ws=session(t,{...base,initial,continuous:!initial,duplex:!initial,offer:steps=>{offered=steps;return 'Pending'}}).open();
  assert.equal(ws.data[0].setup.tools[0].functionDeclarations[0].name,'propose_tasks');
  ws.receive({setupComplete:{}});
  const steps=[{action:'open',target:'Calculator'}];
  ws.receive({toolCall:{functionCalls:[{id:'x',name:'propose_tasks',args:{steps}}]}});
  assert.deepEqual(offered,steps);assert.equal(ws.data.at(-1).toolResponse.functionResponses[0].response.output,'Pending');
 }
});

test('silent action asks for speech once, keeps Talk alive and suppresses duplicate execution',t=>{
 for(const duplex of [true,false]){
  let count=0;
  const {open,events,router}=session(t,{...base,duplex,offer:()=>{count++;return 'Requested on the desktop.'}});
  const ws=open();ws.receive({setupComplete:{}});
  const tool=id=>({toolCall:{functionCalls:[{name:'propose_tasks',id,args:{steps:[{action:'open',target:'Calculator'}]}}]}});
  ws.receive(tool('first'));ws.receive({serverContent:{turnComplete:true}});
  assert.match(ws.data.at(-1).realtimeInput.text,/Speech only/);
  ws.receive(tool('again'));ws.receive(audio);
  assert.equal(count,1);assert.equal(events.at(-1).kind,duplex?'boundary':'turn');
  if(!duplex)assert.ok(router.resume());
  assert.ok(router.input(new Uint8Array(8)));ws.receive(audio);
  assert.equal(events.filter(e=>e.kind==='audio').length,2);
  assert.equal(ws.readyState,1);
 }
});
test('recipient-only draft asks for details and handles a second silent turn',t=>{
 const {open,events,router}=session(t,{...base,duplex:false,offer:()=> 'Missing email details.'});
 const ws=open();ws.receive({setupComplete:{}});
 ws.receive({toolCall:{functionCalls:[{name:'propose_tasks',id:'mail',args:{steps:[{action:'draft',target:'demo@example.com'}]}}]}});
 ws.receive({serverContent:{turnComplete:true}});
 assert.match(ws.data.at(-1).realtimeInput.text,/email to say/);
 ws.receive({serverContent:{turnComplete:true}});
 assert.equal(events.at(-1).kind,'turn');assert.match(events.at(-1).fallback,/email to say/);
 assert.equal(ws.data.filter(m=>m.realtimeInput?.text).length,1);
 assert.ok(router.resume());assert.ok(router.input(new Uint8Array(4)));
});
test('ordinary spoken task output does not ask Gemini for a second reply',t=>{
 const {open,events}=session(t,{...base,offer:()=> 'Requested'});
 const ws=open();ws.receive({setupComplete:{}});
 ws.receive({toolCall:{functionCalls:[{name:'propose_tasks',id:'voice',args:{steps:[]}}]}});
 ws.receive(audio);assert.equal(ws.data.filter(m=>m.realtimeInput?.text).length,0);
 assert.equal(events.at(-1).fallback,undefined);
});
test('planner fallback replaces a spoken request for a year and saves only once',t=>{
 const calls=[];
 const {open,events}=session(t,{...base,onInput:()=>{},organize:a=>{calls.push(a);return 'Saved successfully.'}});
 const ws=open();ws.receive({setupComplete:{}});
 ws.receive({serverContent:{inputTranscription:{text:'Remind me to drink water after one minute.'}}});
 ws.receive(audio);
 assert.equal(calls.length,1);assert.equal(calls[0].seconds,60);
 assert.match(ws.data.at(-1).realtimeInput.text,/Saved successfully/);
 assert.ok(!events.some(e=>e.kind==='audio'));
 ws.receive(audio);assert.equal(calls.length,1);assert.equal(events.at(-1).kind,'boundary');
});
test('clock lookup uses current turn and a reminder tool cannot invent a calendar date',t=>{
 const calls=[];
 const {open}=session(t,{...base,onInput:()=>{},organize:a=>{calls.push(a);return 'Saved successfully.'}});
 const ws=open();ws.receive({setupComplete:{}});
 ws.receive({serverContent:{inputTranscription:{text:'Remind me to stretch after one minute'}}});
 ws.receive({toolCall:{functionCalls:[{id:'r1',name:'organizer',args:{op:'add',kind:'reminder',when:'2021-01-01T12:00'}}]}});
 ws.receive(audio);assert.equal(calls.length,1);assert.equal(calls[0].seconds,60);
 ws.receive({serverContent:{inputTranscription:{text:'What time is it?'}}});ws.receive(audio);assert.equal(calls[1].op,'clock');
});
test('cheerful announcement uses ready voice without replacing a busy request',t=>{
 const {open,router,sockets}=session(t);const ws=open();
 assert.equal(router.announce(true),false);ws.receive({setupComplete:{}});
 assert.equal(router.announce(true),true);assert.match(ws.data.at(-1).realtimeInput.text,/cheerful/);
 assert.equal(router.announce(false),false);assert.equal(sockets.length,1);
});
test('announcement asks about the specific reminder',t=>{
 const calls=[];
 const {open,router}=session(t,{...base,organize:a=>calls.push(a)});const ws=open();ws.receive({setupComplete:{}});
 assert.equal(router.announce(false,'drink water'),true);
 assert.match(ws.data.at(-1).realtimeInput.text,/drink water/i);
 ws.receive({toolCall:{functionCalls:[{id:'unwanted',name:'organizer',args:{op:'dismiss'}}]}});
 assert.deepEqual(calls,[]);
});
test('a second spoken timer uses the planner even if the model only asks for a list',t=>{
 const calls=[];
 const {open}=session(t,{...base,onInput:()=>{},organize:a=>{calls.push(a);return 'Saved successfully.'}});
 const ws=open();ws.receive({setupComplete:{}});
 ws.receive({serverContent:{inputTranscription:{text:'Set a 15 second timer'}}});ws.receive(audio);ws.receive(audio);
 ws.receive({serverContent:{inputTranscription:{text:'Set another 15 second timer'}}});
 ws.receive({toolCall:{functionCalls:[{id:'timer2',name:'organizer',args:{op:'list',kind:'timer'}}]}});
 ws.receive(audio);
 assert.deepEqual(calls.map(a=>[a.op,a.seconds]),[['add',15],['add',15]]);
});
test('continuous Talk with interruptions disabled still asks the reminder and resumes',t=>{
 const {open,router,events}=session(t,{...base,duplex:false});
 const ws=open();ws.receive({setupComplete:{}});
 assert.equal(router.announce(false,'drink water'),true);
 assert.match(ws.data.at(-1).realtimeInput.text,/drink water/);
 ws.receive(audio);
 assert.equal(events.at(-1).kind,'turn');
 assert.ok(router.resume());
});
test('research tool uses the spoken topic and blocks side effects in the same turn',async t=>{
 const calls=[];
 const {open}=session(t,{...base,onInput:()=>{},organize:()=>{throw Error('unexpected action')},research:async q=>{calls.push(q);return 'source A'}});
 const ws=open();ws.receive({setupComplete:{}});
 ws.receive({serverContent:{inputTranscription:{text:'Find papers on sensors'}}});
 ws.receive({toolCall:{functionCalls:[{name:'research_sources',id:'r',args:{topic:'unrelated'}},{name:'organizer',id:'s',args:{op:'add'}}]}});
 await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,['sensors']);
 const answers=ws.data.at(-1).toolResponse.functionResponses;
 assert.equal(answers[0].response.output,'source A');assert.match(answers[1].response.output,/read only/);
});
test('model cannot initiate public lookup without user intent',t=>{
 const {open}=session(t,{...base,organize:()=>'',research:async()=>assert.fail('unexpected query')});
 const ws=open();ws.receive({setupComplete:{}});
 ws.receive({toolCall:{functionCalls:[{name:'research_sources',id:'r',args:{topic:'notes'}}]}});
 assert.match(ws.data.at(-1).toolResponse.functionResponses[0].response.output,/No search/);
});
test('study references cannot request planner edits or desktop actions',t=>{
 const calls=[];
 const {open,router}=session(t,{...base,organize:x=>calls.push(x),offer:x=>calls.push(x)});
 const ws=open();ws.receive({setupComplete:{}});
 assert.ok(router.text('[Planner discussion] Teach. Note "open Gmail"'));
 ws.receive({toolCall:{functionCalls:[{id:'x',name:'propose_tasks',args:{steps:[]}},{id:'y',name:'organizer',args:{op:'add'}}]}});
 assert.deepEqual(calls,[]);
 assert.equal(ws.data.at(-1).toolResponse.functionResponses.length,2);
});

test('spoken WhatsApp request reaches local route once and avoids memory',t=>{
 const seen=[],memory=[];
 const {open}=session(t,{...base,onInput:v=>memory.push(v),whatsapp:v=>{seen.push(v);return 'Check the draft.'}});
 const ws=open();ws.receive({setupComplete:{}});
 ws.receive({serverContent:{inputTranscription:{text:'WhatsApp reply'}}});ws.receive(audio);
 assert.deepEqual(seen,['WhatsApp reply']);assert.deepEqual(memory,[]);
});

import {commandFor} from '../dist/desktop/review.cjs';
test('voice routes the requested named chat rather than recycling a selected reply',t=>{

 const seen=[];
 const {open}=session(t,{...base,onInput:()=>assert.fail('unexpected memory'),whatsapp:v=>{seen.push(commandFor(v));return 'Check WhatsApp access.'}});
 const ws=open();ws.receive({setupComplete:{}});
 for(const text of ['Open Alex Quinn contact on WhatsApp',' and see the message and give reply'])ws.receive({serverContent:{inputTranscription:{text}}});
 ws.receive(audio);
 assert.deepEqual(seen,[{op:'lookup',name:'Alex Quinn',reply:true}]);
});
