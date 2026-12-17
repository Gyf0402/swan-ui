import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CompileUnavailable } from '../../../prototype/src/compile-pool.mjs';
import { createCompileService } from '../../../prototype/src/compile-service.mjs';
import { encodeStudioRequest, decodeStudioResult, maxStudioResult } from '../../services/compiler/studio-protocol.mjs';

const childPath = fileURLToPath(new URL('../../services/compiler/studio-child.mjs',import.meta.url));
const maxActive = 2;
const workerOptions = {
  SWAN_COMPILE_STUDIO_LIMIT: String(maxActive),
  SWAN_COMPILE_STUDIO_QUEUE: '2',
  SWAN_COMPILE_TIMEOUT_MS: '15000',
};

// The cache and scheduler stay in the existing application. No HTTP route,
// file path, environment variable or client option selects the child program.
export function studioProcesses(launch = spawn) {
  const children = new Set();
  const metrics = { started:0, completed:0, lost:0, active:0 };
  let closed = false;
  const failure = () => new CompileUnavailable('unavailable');

  function terminate(slot, graceful = false) {
    if (!slot.stopping) {
      slot.stopping = true;
      clearTimeout(slot.idle);
      if (graceful && !slot.job) {
        slot.child.stdin.end();
        slot.watchdog = setTimeout(() => slot.child.kill('SIGKILL'), 1500);
        slot.watchdog.unref();
      } else slot.child.kill('SIGKILL');
    }
    return slot.done;
  }

  function newSlot() {
    const child = launch(process.execPath, ['--max-old-space-size=256', childPath], {
      windowsHide:true, shell:false, cwd:import.meta.dirname,
      env:{
        ...(process.platform === 'win32' && {SystemRoot:process.env.SystemRoot}),
        GOMAXPROCS:'2', GOMEMLIMIT:'192MiB',
      },
      stdio:['pipe','pipe','ignore'],
    });
    const end = Promise.withResolvers();
    const slot = { child, done:end.promise, stopping:false, job:null };
    children.add(slot);
    function failed() { void terminate(slot); }
    child.on('error', failed);
    child.stdin.on('error', failed);
    child.stdout.on('error', failed);
    // A live process can close stdout before exiting. Retire the slot before it
    // can receive another job, even if the child is still holding stdin open.
    child.stdout.once('end', failed);
    child.stdout.on('data', chunk => {
      const job = slot.job;
      if (slot.stopping) return;
      if (!job || job.signal.aborted) return failed();
      const newline = chunk.indexOf(10);
      const count = newline < 0 ? chunk.length : newline;
      if (job.length + count > maxStudioResult || (newline >= 0 && count !== chunk.length-1)) return failed();
      job.parts.push(chunk.subarray(0,count));
      job.length += count;
      if (newline < 0) return;
      try {
        const result = decodeStudioResult(Buffer.concat(job.parts,job.length),job.id);
        if (result.bundle && result.bundle.entry !== job.entry) return failed();
        job.signal.removeEventListener('abort',failed);
        slot.job = null;
        metrics.completed++;
        metrics.active--;
        slot.idle = setTimeout(() => void terminate(slot,true),30000);
        slot.idle.unref();
        job.resolve(result);
      } catch { failed(); }
    });
    child.once('close', () => {
      clearTimeout(slot.idle);
      clearTimeout(slot.watchdog);
      children.delete(slot);
      if (!slot.stopping || slot.job) metrics.lost++;
      if (slot.job) {
        const job=slot.job;
        slot.job=null;
        job.signal.removeEventListener('abort',failed);
        metrics.active--;
        job.reject(failure());
      }
      end.resolve();
    });
    slot.failed = failed;
    return slot;
  }

  async function run(project, signal) {
    if (closed || signal.aborted) throw failure();
    const id = randomBytes(16).toString('hex');
    let frame;
    try { frame = encodeStudioRequest(id,project); }
    catch { throw failure(); }
    let slot = [...children].find(s => !s.job && !s.stopping);
    if (!slot) {
      if (children.size >= maxActive) throw new CompileUnavailable('busy');
      try { slot = newSlot(); }
      catch { throw failure(); }
    }
    clearTimeout(slot.idle);
    const pending = Promise.withResolvers();
    slot.job = { id, entry:project.entry, signal, parts:[], length:0, ...pending };
    metrics.started++;
    metrics.active++;
    signal.addEventListener('abort',slot.failed,{once:true});
    try { slot.child.stdin.write(frame); }
    catch { slot.failed(); }
    return pending.promise;
  }

  const service = createCompileService(workerOptions, undefined, run);
  const compiler = {
    project(project, options) {
      if (closed) return Promise.reject(failure());
      return service.project(project, options);
    },
  };
  function emergencyStop() {
    for (const slot of children) slot.child.kill('SIGKILL');
  }
  process.once('exit',emergencyStop);
  return {
    compiler,
    stats:()=>({...metrics}),
    async close() {
      closed = true;
      await Promise.all([...children].map(slot=>terminate(slot,true)));
      process.off('exit',emergencyStop);
    },
  };
}
