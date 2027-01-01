const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),{join}=require('node:path'),{tmpdir}=require('node:os');
const {conversation,extract}=require('../dist/desktop/conversation.cjs');
const {memoryStore}=require('../dist/desktop/memory.cjs');
const {LiveConnection}=require('../dist/desktop/live.cjs');
function setup(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'maya-voice-memory-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=memoryStore(dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()});
 const open=()=>conversation(dir,store);
 const c=open();
 return {...c,open,list:()=>c.request({op:'list'}),mode:mode=>c.request({op:'mode',mode})};
}
test('manual default and opt in persist, pending facts are temporary',t=>{
 const x=setup(t);
 assert.equal(x.enabled(),false);x.capture('My name is Sam');assert.equal(x.list().items.length,0);
 x.mode('review');x.capture('My name is Sam');assert.equal(x.list().pending.length,1);
 assert.equal(x.open().enabled(),true);assert.equal(x.open().request({op:'list'}).pending.length,0);
 x.mode('off');assert.equal(x.list().pending.length,0);
});
test('auto saves routine facts, prevents duplicates and holds changed names',t=>{
 const x=setup(t);x.mode('auto');
 x.capture('My name is Nikhil and I am learning Python. I prefer Tenglish.');
 assert.equal(x.list().items.length,3);
 x.capture('My name is Nikhil.');x.capture('My name is Krishna.');
 assert.equal(x.list().items.length,3);assert.equal(x.list().pending.length,1);
});
test('dates and personal context require review and can be discarded',t=>{
 const x=setup(t);x.mode('auto');x.capture('My birthday is on June 12. I live in Greenfield.');
 const {items,pending}=x.list();assert.equal(items.length,0);assert.equal(pending.length,2);
 assert.equal(pending[0].category,'Important date');
 x.request({op:'dismiss',token:pending[1].token});
 const action={...pending[0],op:'approve',confirmed:true};
 assert.equal(x.request(action).items.length,1);assert.ok(x.request(action).error);
 assert.equal(x.list().pending.length,0);
});
test('skip secrets, examples, questions, negative instructions and oversized turns',()=>{
 for(const s of ['My name is Sam. Do not save this','My name is Sam?','My name is Sam. My PIN is 1234','I prefer password abc','I live in abc@example.com','For example my name is Sam','I prefer '+'a'.repeat(900)])
   assert.deepEqual(extract(s),[]);
});
test('Telugu and Tenglish phrases',()=>{
 assert.equal(extract('నా పేరు కౌశిక్')[0].text,'My name is కౌశిక్');
 assert.equal(extract('Naa peru Nikhil')[0].text,'My name is Nikhil');
 assert.equal(extract('Nenu Python nerchukuntunna')[0].category,'Goal');
});
test('Live collects input fragments only, ignores model and preview, drops cut turns',t=>{
 const sent=[],heard=[];
 const ws={readyState:1,bufferedAmount:0,send:x=>sent.push(JSON.parse(x)),close(){}};
 const client=new LiveConnection(()=>{},()=>ws);t.after(()=>client.stop());
 const msg=serverContent=>ws.onmessage({data:JSON.stringify({serverContent})});
 client.start('fake',undefined,undefined,true,true,s=>heard.push(s));ws.onopen();
 assert.deepEqual(sent[0].setup.inputAudioTranscription,{});
 ws.onmessage({data:'{"setupComplete":{}}'});
 msg({inputTranscription:{text:'My name is Bob'}});msg({interrupted:true});
 msg({inputTranscription:{text:'My name'}});msg({inputTranscription:{text:' is Sam'},outputTranscription:{text:'My name is MAYA'},turnComplete:true});
 assert.deepEqual(heard,['My name is Sam']);
 client.start('fake',undefined,'English',false,false,s=>heard.push(s));ws.onopen();
 assert.equal(sent.at(-1).setup.inputAudioTranscription,undefined);
});
test('recall requires individual approval, survives restart, and resets on edit or delete',t=>{
 const x=setup(t);x.mode('auto');x.capture('My name is Mira. I am learning Python.');
 const id=x.list().items.find(i=>i.text.includes('Mira')).id;
 const allow={op:'recall',id,enabled:true,confirmed:true};
 assert.deepEqual(x.recall(),[]);
 assert.ok(x.request({...allow,confirmed:false}).error);
 x.request(allow);
 assert.deepEqual(x.open().recall(),['My name is Mira']);
 x.request({...allow,enabled:false});assert.deepEqual(x.open().recall(),[]);
 x.request(allow);
 x.request({op:'save',id,confirmed:true,category:'Personal',text:'My name is Nikhil'});
 assert.deepEqual(x.open().recall(),[]);
 x.request(allow);x.request({op:'delete',id,confirmed:true});assert.deepEqual(x.open().recall(),[]);
});
test('only selected memories reach fresh Live setup, never preview',t=>{
 const x=setup(t);x.mode('auto');x.capture('My name is Mira. I am learning Python.');
 x.request({op:'recall',id:x.list().items.find(i=>i.text.includes('Mira')).id,enabled:true,confirmed:true});
 const sent=[],ws={readyState:1,bufferedAmount:0,send:s=>sent.push(JSON.parse(s)),close(){}};
 const client=new LiveConnection(()=>{},()=>ws);t.after(()=>client.stop());
 for(const language of [undefined,'English']){
   client.start('dummy',undefined,language,false,false,undefined,x.open().recall());ws.onopen();
   const s=sent.at(-1).setup.systemInstruction.parts[0].text;
   assert.equal(s.includes('My name is Mira'),!language);
   assert.doesNotMatch(s,/Python|no tools, screen access or saved memories/);
 }
});
test('background continuous session stays connected across quiet turns',t=>{
 const ws={readyState:1,bufferedAmount:0,send(){},close(){}};
 const client=new LiveConnection(()=>{},()=>ws);t.after(()=>client.stop());
 client.start('dummy',undefined,undefined,true,false,undefined,[],true);ws.onopen();
 ws.onmessage({data:'{"setupComplete":{}}'});
 assert.equal(client.timer._destroyed,true);
 ws.onmessage({data:JSON.stringify({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAA='}}]},turnComplete:true}})});
 assert.equal(client.resume(),true);assert.equal(client.timer._destroyed,true);
});
test('natural mode separates both parents, even after restart',t=>{
 const x=setup(t);x.mode('natural');
 x.capture("My name is Nikhil. My mom's name is Anu and my dad's name is Raj.");
 const facts=x.open().recall();
 assert.deepEqual(facts.sort(),["My father's name is Raj","My mother's name is Anu","My name is Nikhil"].sort());
 x.capture('My mom and dad are Anu and Raj.');
 assert.equal(x.list().items.length,3);
 x.capture("My mom's name is Aruna.");assert.equal(x.list().pending.length,1);
 x.mode('off');assert.deepEqual(x.open().recall(),[]);
});
test('natural family in Telugu, Tenglish and joint names',t=>{
 const x=setup(t);x.mode('natural');x.capture('Maa amma peru Anu and maa nanna peru Ravi.');
 assert.equal(x.list().items.length,2);
 x.capture('నా అక్క పేరు కావ్య');
 assert.equal(x.list().items.length,3);
 x.capture("My mother's and father's names are Anu and Ravi.");
 assert.equal(x.list().items.length,3);
});
test('categorizes daily life and only accepts grounded suggestions',t=>{
 const x=setup(t);x.mode('natural');
 x.capture('My goal is to study embedded systems. I recently completed my degree. I usually read in the morning. I like Telugu. I live in Hyderabad.');
 assert.deepEqual(x.list().items.map(i=>i.category).sort(),['Behavior','Goal','Life','Milestone','Preference']);
 x.capture('Weekends are for painting.',[{category:'Behavior',quote:'Weekends are for painting'},{category:'Relationship',quote:'My dad is Bob'}]);
 assert.equal(x.list().items.length,6);
 x.capture('My password is secret. I like blue.');assert.equal(x.list().items.length,6);
});
test('personalized first turn greets before opening mic, then accepts the user',t=>{
 const sent=[],events=[],heard=[],ws={readyState:1,bufferedAmount:0,send:s=>sent.push(JSON.parse(s)),close(){}};
 const client=new LiveConnection(e=>events.push(e.kind),()=>ws);t.after(()=>client.stop());
 const msg=m=>ws.onmessage({data:JSON.stringify(m)});
 client.start('fake',undefined,undefined,true,false,(s,h)=>heard.push([s,h]),['My name is Nikhil'],false,true);
 ws.onopen();msg({setupComplete:{}});
 assert.equal(sent[0].setup.tools[0].functionDeclarations[0].name,'note_fact');
 assert.match(sent[1].realtimeInput.text,/greeting/);
 assert.deepEqual(events,[]);
 msg({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAA='}}]},turnComplete:true}});
 assert.deepEqual(events,['audio','ready']);
 msg({serverContent:{inputTranscription:{text:'I enjoy dancing'}}});
 msg({toolCall:{functionCalls:[{name:'note_fact',id:'1',args:{category:'Preference',quote:'I enjoy dancing'}}]}});
 assert.equal(sent.at(-1).toolResponse.functionResponses[0].id,'1');
 msg({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAA='}}]},turnComplete:true}});
 assert.equal(heard.length,1);assert.equal(heard[0][1][0].quote,'I enjoy dancing');
 assert.equal(events.at(-1),'turn');
});
test('parent clauses without punctuation stay distinct, secret phrases are skipped',t=>{
 const x=setup(t);x.mode('natural');
 x.capture('My mom name is Tara my dad name is Arun');
 assert.deepEqual(x.recall().sort(),["My mother's name is Tara","My father's name is Arun"].sort());
 x.capture("Do not save this. My brother's name is Sam.");
 assert.equal(x.list().items.length,2);
});
