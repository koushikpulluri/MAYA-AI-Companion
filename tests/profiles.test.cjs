const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {profileManager,checkGoogle}=require('../dist/desktop/profiles.cjs');
const key='example-only-not-a-real-key-0000';
const other='example-only-not-a-real-key-1111';
const add={op:'add',name:'Personal',key};
const list={op:'list'};
function setup(t){
  const dir=fs.mkdtempSync(join(tmpdir(),'maya-keys-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  // A reversible stand-in to verify the storage boundary, never used in the app.
  const cipher={isEncryptionAvailable:()=>true,
    encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()};
  const calls=[];
  const open=()=>profileManager(dir,cipher,async k=>{calls.push(k);});
  return {dir,file:join(dir,'gemini-profiles.bin'),cipher,open,calls,run:open()};
}
test('first launch and offline preference need no connection or key',async t=>{
  const {run,open,calls}=setup(t);
  assert.equal((await run(list)).first,true);
  await run({op:'offline'});
  assert.equal((await open()(list)).first,false);
  assert.deepEqual(calls,[]);
});
test('encrypted storage boundary, restart and explicit profile switching',async t=>{
  const {run,open,file,calls}=setup(t);
  const first=await run(add);
  assert.ok(first.active);
  assert.ok(!JSON.stringify(first).includes(key));
  assert.ok(!fs.readFileSync(file).includes(key));
  const second=await run({...add,name:'Work',key:other});
  assert.equal(second.profiles.length,2);
  assert.equal((await open()(list)).active,second.active);
  await run({op:'select',id:first.active});
  assert.equal((await open()(list)).active,first.active);
  assert.deepEqual(calls,[key,other]);
  await run({op:'offline'});
  const offline=await open()(list);
  assert.equal(offline.active,null);
  assert.equal(offline.profiles.length,2);
});
test('invalid keys, duplicate names and keys never call Google',async t=>{
  const {run,calls}=setup(t);
  assert.ok((await run({...add,key:'bad'})).error);
  await run(add);
  assert.ok((await run({...add,name:'Work'})).error);
  assert.ok((await run({...add,name:'personal',key:other})).error);
  assert.deepEqual(calls,[key]);
});
test('rejected replacement preserves previous key, successful replacement persists',async t=>{
  const {dir,cipher,run,calls,open}=setup(t);
  const id=(await run(add)).active;
  const denied=profileManager(dir,cipher,async()=> 'Denied');
  const replace={op:'replace',id,key:other};
  assert.equal((await denied(replace)).error,'Denied');
  await open()({op:'test',id});
  assert.equal(calls.at(-1),key);
  await run(replace);
  await open()({op:'test',id});
  assert.equal(calls.at(-1),other);
});
test('delete needs confirmation and never rotates accounts',async t=>{
  const {run,open}=setup(t);
  await run(add);
  const id=(await run({...add,name:'Work',key:other})).active;
  assert.ok((await run({op:'delete',id})).error);
  assert.equal((await run(list)).profiles.length,2);
  await run({op:'delete',id,confirmed:true});
  const result=await open()(list);
  assert.equal(result.active,null);
  assert.equal(result.profiles.length,1);
  await run({op:'delete',id:result.profiles[0].id,confirmed:true});
  assert.deepEqual((await open()(list)).profiles,[]);
});
test('encryption failure and corrupt storage fail closed',async t=>{
  const {run,cipher,file,calls}=setup(t);
  cipher.isEncryptionAvailable=()=>false;
  assert.ok((await run(add)).error);
  assert.ok(!fs.existsSync(file));
  cipher.isEncryptionAvailable=()=>true;
  fs.writeFileSync(file,'broken');
  assert.ok((await run(add)).error);
  assert.equal(fs.readFileSync(file,'utf8'),'broken');
  assert.deepEqual(calls,[]);
});
test('Google check uses one model-list request with header and no redirects',async()=>{
  const result=await checkGoogle(key,async(url,options)=>{
    assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1');
    assert.equal(options.headers['x-goog-api-key'],key);
    assert.equal(options.redirect,'error');
    assert.equal(options.body,undefined);
    return Response.json({models:[{name:'models/test'}]});
  });
  assert.equal(result,undefined);
});
test('Google errors do not expose request details or key',async()=>{
  for(const status of [400,401,403,429,503]){
    const message=await checkGoogle(key,async()=>new Response(key,{status}));
    assert.ok(message && !message.includes(key));
  }
  const failure=await checkGoogle(key,async()=>{throw Error(key)});
  assert.ok(failure && !failure.includes(key));
  assert.ok(await checkGoogle(key,async()=>Response.json({})));
});
test('Live resolves only the currently selected key inside the main process',async t=>{
  const {run}=setup(t);
  const saved=await run(add);
  assert.equal(run.activeKey(saved.active),key);
  assert.equal(run.activeKey('other'),undefined);
  assert.ok(!JSON.stringify(saved).includes(key));
  await run({op:'offline'});
  assert.equal(run.activeKey(saved.active),undefined);
});
