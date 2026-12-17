import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeCluster } from './postgres-files.mjs';

function sandbox(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'swan-ui-pilot-'));
  t.after(() => removeCluster(root));
  return root;
}

test('cluster cleanup rejects unrelated directories and an active postmaster', t => {
  const root = sandbox(t);
  const pid = join(root, 'pgdata', 'postmaster.pid');
  let called = false;
  const unexpected = () => { called = true; };
  mkdirSync(join(root, 'pgdata'));
  assert.throws(() => removeCluster(join(root, 'pgdata'), unexpected));
  assert.throws(() => removeCluster(tmpdir(), unexpected));
  writeFileSync(pid, 'test', {flag:'wx'});
  try {
    assert.throws(() => removeCluster(root, unexpected), /still running/);
  } finally {
    unlinkSync(pid);
  }
  assert.equal(called, false);
});

test('permanent errors are reported immediately, not swallowed', t => {
  const root = sandbox(t);
  const problem = Object.assign(new Error('fixture'), {code:'EIO'});
  assert.throws(() => removeCluster(root, () => { throw problem; }, assert.fail), e => e === problem);
});

test('temporary locks retry only on Windows and persistent locks still fail', t => {
  const root = sandbox(t);
  const busy = Object.assign(new Error('fixture'), {code:'EPERM'});
  const delays = [];
  assert.throws(() => removeCluster(root, () => { throw busy; }, ms => delays.push(ms)), e => e === busy);
  assert.deepEqual(delays, process.platform === 'win32' ? [150,300,600,1200] : []);
});

test('a retried cleanup rechecks the postmaster guard before touching the directory',
  { skip:process.platform !== 'win32' }, t => {
    const root = sandbox(t);
    mkdirSync(join(root,'pgdata'));
    const pid = join(root,'pgdata','postmaster.pid');
    let attempts = 0;
    try {
      assert.throws(() => removeCluster(root, () => {
        attempts++;
        throw Object.assign(new Error('fixture'), {code:'EBUSY'});
      }, () => writeFileSync(pid, 'test', {flag:'wx'})), /still running/);
      assert.equal(attempts, 1);
    } finally {
      unlinkSync(pid);
    }
  });
