import { decodeStudioRequest, encodeStudioResult, maxStudioRequest } from './studio-protocol.mjs';

const { stdin, stdout } = process;
const line = Buffer.allocUnsafe(maxStudioRequest);
let used = 0;
let busy = false;

// A broken pipe or a second request while busy invalidates this child. The
// parent owns deadlines and can replace it without replaying any partial frame.
function stop() {
  process.exit(1);
}

async function compile({ id, project }) {
  let reply;
  try {
    const { buildProject } = await import('../../../prototype/src/compile-project.mjs');
    reply = encodeStudioResult(id, await buildProject(project));
  } catch {
    // Only buildProject's structured diagnostics can cross the pipe.
    reply = encodeStudioResult(id);
  }
  stdout.write(reply, error => {
    if (error) stop();
    busy = false;
  });
}

stdin.on('error', stop);
stdout.on('error', stop);
stdin.on('end', () => {
  if (used) stop();
});
stdin.on('data', chunk => {
  const lf = chunk.indexOf(10);
  const size = lf === -1 ? chunk.length : lf;
  if (busy || used + size > line.length || (lf !== -1 && lf !== chunk.length - 1)) stop();
  chunk.copy(line, used, 0, size);
  used += size;
  if (lf === -1) return;
  try {
    const request = decodeStudioRequest(line.subarray(0, used));
    used = 0;
    busy = true;
    void compile(request).catch(stop);
  } catch {
    stop();
  }
});
