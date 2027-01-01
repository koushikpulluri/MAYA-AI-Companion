import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import electron from 'electron';
import { defaults, renderProbe } from '../.test-output/probe.js';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const pkg = read('package.json');

test('direct dependencies match lockfile and installed packages', () => {
  const lock = read('package-lock.json');
  for (const [name, version] of Object.entries({...pkg.dependencies,...pkg.devDependencies})) {
    const path = 'node_modules/' + name;
    assert.equal(lock.packages[path].version, version);
    assert.equal(read(path + '/package.json').version, version);
    assert.ok(lock.packages[path].integrity);
  }
});
test('Electron binary reports pinned version in Node mode', () => {
  const version = execFileSync(electron, ['-p','process.versions.electron'], {
    windowsHide: true, timeout: 15000, encoding: 'utf8',
    env: {...process.env, ELECTRON_RUN_AS_NODE:'1'}
  });
  assert.equal(version.trim(), pkg.devDependencies.electron);
});
test('compiled TSX renders the expected markup', () => {
  assert.equal(renderProbe(), '<span data-theme="system">MAYA</span>');
});
test('startup defaults keep sensitive capabilities off', () => {
  for (const key of ['microphone','camera','screenSharing','automation','cloudSession'])
    assert.equal(defaults[key], false, key);
  assert.equal(defaults.memoryRequiresApproval, true);
});
