import assert from 'node:assert/strict';
import { existsSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

// Both rehearsals use the same pinned package with npm ci --ignore-scripts.
// Install the necessary loader aliases only under this run's temporary root.
export function linkPostgresLibraries(initdb, root, env) {
  if (process.platform !== 'linux') return;
  const native = dirname(dirname(initdb));
  const links = JSON.parse(readFileSync(join(native, 'pg-symlinks.json'), 'utf8'));
  for (const { source, target } of links) {
    for (const name of [source, target]) {
      assert.equal(typeof name, 'string');
      assert.match(name, /^native\/lib\/lib[\w.]+$/);
    }
    symlinkSync(join(dirname(native), source), join(root, basename(target)));
  }
  env.LD_LIBRARY_PATH = root + ':' + join(native, 'lib');
}

// libuv can briefly report EPERM even after pg_ctl -w has returned. Delay
// retrying the *outer* call as well, since Windows can fail before traversal.
// Synchronous cleanup also runs from the process exit hook.
function wait(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function removeCluster(root, remove = rmSync, pause = wait) {
  const parent = realpathSync(tmpdir());
  for (let attempt = 0; ; attempt++) {
    assert.equal(dirname(root), parent);
    assert.match(basename(root), /^swan-(?:ui-pilot|56)-[A-Za-z0-9]{6}$/);
    assert.equal(realpathSync(root), root);
    assert(!existsSync(join(root, 'pgdata', 'postmaster.pid')), 'Temporary cluster is still running');
    try {
      remove(root, { recursive: true, maxRetries: 2, retryDelay: 100 });
      return;
    } catch (error) {
      if (process.platform !== 'win32' || !['EPERM', 'EBUSY', 'ENOTEMPTY'].includes(error.code)
          || attempt >= 4) throw error;
      pause(150 * 2 ** attempt);
    }
  }
}
