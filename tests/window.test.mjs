import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import electron from 'electron';

test('real Electron window, local IPC, isolation, lifecycle and controls', () => {
  const dir = mkdtempSync(join(tmpdir(), 'maya-window-'));
  try {
    const run = spawnSync(electron, ['--user-data-dir=' + dir,'tests/window.cjs'], {
      timeout: 40000, encoding:'utf8', env:{...process.env, MAYA_TEST_DIR:dir}
    });
    if(run.error) throw run.error;
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.equal(readFileSync(join(dir,'result.txt'),'utf8'), 'passed');
  } finally {
    rmSync(dir, {recursive:true, force:true, maxRetries:4});
  }
});
