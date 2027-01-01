const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),{join}=require('node:path'),{tmpdir}=require('node:os');
const {memoryStore}=require('../dist/desktop/memory.cjs');
const mock={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()};
const add={op:'save',confirmed:true,category:'Goal',text:'I am learning Python.'};
function setup(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'maya-memory-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {dir,path:join(dir,'memories.bin'),run:memoryStore(dir,mock)};
}
test('list and unapproved changes create no file',t=>{
 const {run,path}=setup(t);
 assert.deepEqual(run({op:'list'}).items,[]);
 assert.ok(run({...add,confirmed:false}).error);assert.ok(!fs.existsSync(path));
});
test('cipher receives all fields and the saved record reloads',t=>{
 const {dir,path,run}=setup(t);
 const a=run(add);
 assert.equal(a.items.length,1);
 assert.ok(!fs.readFileSync(path).includes(add.text));
 assert.deepEqual(memoryStore(dir,mock)({op:'list'}),a);
});
test('reject duplicates with different spacing, case or category',t=>{
 const {run}=setup(t);run(add);
 assert.ok(run({...add,category:'Personal',text:' i AM learning   python. '}).error);
 assert.equal(run({op:'list'}).items.length,1);
});
test('edit Telugu text in place and require confirmed deletion',t=>{
 const {run,dir}=setup(t),id=run(add).items[0].id;
 const text='నేను పైథాన్ నేర్చుకుంటున్నాను';
 assert.equal(run({...add,id,text}).items[0].text,text);
 assert.ok(run({op:'delete',id}).error);
 assert.equal(run({op:'delete',id,confirmed:true}).items.length,0);
 assert.deepEqual(memoryStore(dir,mock)({op:'list'}).items,[]);
});
test('invalid or stale entries cannot overwrite the collection',t=>{
 const {run}=setup(t);const original=run(add);
 for(const patch of [{category:'unknown'},{text:' '},{text:'x'.repeat(501)},{id:'unknown'},{op:'bad'}])
   assert.ok(run({...add,...patch}).error);
 assert.deepEqual(run({op:'list'}),original);
});
test('fail closed if encrypted file is unreadable or encryption unavailable',t=>{
 const {run,path,dir}=setup(t);
 assert.ok(memoryStore(dir,{...mock,isEncryptionAvailable:()=>false})(add).error);
 assert.ok(!fs.existsSync(path));fs.writeFileSync(path,'broken');
 assert.ok(run(add).error);assert.equal(fs.readFileSync(path,'utf8'),'broken');
});
