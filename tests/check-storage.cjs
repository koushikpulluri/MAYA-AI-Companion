const {safeStorage}=require('electron');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');

module.exports=function checkStorage(){
  assert.ok(safeStorage.isEncryptionAvailable(),'Windows encryption unavailable');
  const dummy=randomUUID();
  const {memoryStore}=require('../dist/desktop/memory.cjs');
  const store=memoryStore(process.env.MAYA_TEST_DIR,safeStorage);
  const entry=store({op:'save',text:dummy,category:'Personal',confirmed:true}).items[0];
  assert.equal(store({op:'list'}).items[0].text,dummy);
  assert.equal(store({op:'delete',id:entry.id,confirmed:true}).items.length,0);
  const encrypted=safeStorage.encryptString(dummy);
  assert.ok(encrypted.length>0 && !encrypted.includes(dummy),'Expected encrypted bytes');
  assert.equal(safeStorage.decryptString(encrypted),dummy,'Decryption failed');
};
