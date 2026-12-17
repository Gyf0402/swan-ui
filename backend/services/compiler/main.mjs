import { once } from 'node:events';
import { compile } from './bundle.mjs';
import { issue, readFrames, requestType, resultLine } from './protocol.mjs';

const concurrency = 2;
const maxDuration = 30_000;

export function createService(reply, run = compile) {
  const jobs = new Map();
  let executing = 0;

  function finish(job, result) {
    const { frame, controller, timer } = job;
    if (jobs.get(frame.requestId) !== job) return;
    jobs.delete(frame.requestId);
    clearTimeout(timer);
    if (!result || result.status === 'timeout') controller.abort();
    if (result) reply(frame, result);
  }

  async function execute(job) {
    executing++;
    job.started = true;
    let result;
    try {
      result = await run(job.frame.message, job.controller.signal);
    } catch {
      result = { status: 'unavailable' };
    }
    executing--;
    finish(job, Date.now() >= job.deadline ? { status: 'timeout' } : result);
    pump();
  }

  // A cancelled job releases admission immediately. Its replacement runs as
  // soon as a native build has actually stopped, keeping both counts bounded.
  function pump() {
    for (const job of jobs.values()) {
      if (executing === concurrency) break;
      if (job.started) continue;
      if (Date.now() >= job.deadline) finish(job, { status: 'timeout' });
      else void execute(job);
    }
  }

  return frame => {
    const type = requestType(frame);
    if (type === 'drop') return;
    const { kind, requestId, revision, message } = frame;
    const active = jobs.get(requestId);
    if (type === 'cancel') {
      if (active && active.frame.kind === kind && active.frame.revision === revision) finish(active);
      return;
    }
    if (active && active.frame.kind === kind && active.frame.revision === revision) return;
    if (type === 'reject' || active) return reply(frame, { status: 'unavailable' });
    if (message.deadlineMs <= Date.now()) return reply(frame, { status: 'timeout' });
    if (type === 'large') return reply(frame, issue('large', message.entry));
    if (jobs.size >= concurrency) return reply(frame, { status: 'busy' });
    const deadline = Math.min(message.deadlineMs, Date.now() + maxDuration);
    const job = { frame, deadline, controller: new AbortController() };
    job.timer = setTimeout(() => finish(job, { status: 'timeout' }), deadline - Date.now());
    jobs.set(requestId, job);
    pump();
  };
}

if (import.meta.main) {
  const { stdin, stdout } = process;
  stdout.on('error', () => process.exit(1));
  const accept = createService((frame, result) => stdout.write(resultLine(frame, result)));
  try {
    for await (const frame of readFrames(stdin)) {
      if (stdout.writableNeedDrain) await once(stdout, 'drain');
      accept(frame);
    }
  } catch {
    process.exitCode = 1;
  }
}
