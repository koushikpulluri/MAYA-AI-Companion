import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import electron from 'electron';

test('Windows encryption and decryption with temporary data',()=>{
  const dir=mkdtempSync(join(tmpdir(),'maya-storage-'));
  try {
    const result=spawnSync(electron,['--user-data-dir='+dir,'tests/encryption.cjs'],{
      timeout:20000,encoding:'utf8',env:{...process.env,MAYA_TEST_DIR:dir}
    });
    if(result.error) throw result.error;
    assert.equal(result.status,0,result.stderr+result.stdout);
    assert.equal(readFileSync(join(dir,'result.txt'),'utf8'),'passed');
  } finally {
    rmSync(dir,{recursive:true,force:true,maxRetries:4});
  }
});
