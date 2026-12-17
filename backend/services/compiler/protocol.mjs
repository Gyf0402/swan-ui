import { isUtf8 } from 'node:buffer';

const maxInput = 2 * 1024 * 1024;
const maxOutput = 4 * 1024 * 1024;
const maxSource = 1024 * 1024;
const pathPattern = /^([a-zA-Z0-9_@\u00c0-\ud7ff][a-zA-Z0-9_@. \u00c0-\ud7ff-]*\/)*[a-zA-Z0-9_@\u00c0-\ud7ff][a-zA-Z0-9_@. \u00c0-\ud7ff-]*\.(html?|[cm]?[jt]sx?|json|css)$/u;

function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function positive(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function validPath(value) {
  return typeof value === 'string' && value.length <= 256 && pathPattern.test(value);
}

export function requestType(frame) {
  if (frame?.version !== 1 || !['studio', 'snapshot'].includes(frame.kind) ||
      typeof frame.requestId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(frame.requestId) ||
      !positive(frame.revision)) return 'drop';

  const { message } = frame;
  if (!exact(frame, ['version', 'kind', 'requestId', 'revision', 'message'])) return 'reject';
  if (message?.type === 'cancel') return exact(message, ['type']) ? 'cancel' : 'drop';
  if (frame.kind !== 'studio' || message?.type !== 'compile' ||
      !exact(message, ['type', 'deadlineMs', 'entry', 'files', 'dependencies'])) return 'reject';
  const { deadlineMs, entry, files, dependencies } = message;
  if (!positive(deadlineMs) || !validPath(entry) || !Array.isArray(files) || !files.length ||
      !Array.isArray(dependencies) || dependencies.length) return 'reject';

  if (files.length > 128) return 'reject';
  const paths = new Set();
  let bytes = 0;
  for (const file of files) {
    if (!exact(file, ['path', 'content']) || !validPath(file.path) ||
        typeof file.content !== 'string' || !file.content.isWellFormed()) return 'reject';
    paths.add(file.path.toLowerCase());
    bytes += Buffer.byteLength(file.content);
  }
  if (paths.size !== files.length || !files.some(file => file.path === entry)) return 'reject';
  return bytes > maxSource ? 'large' : 'compile';
}

export function issue(kind, file, line = 1, column = 1) {
  const descriptions = {
    syntax: '请检查语法或导出声明。',
    module: '请检查项目文件路径和支持的模块名称。',
    remote: '预览不支持外部资源。',
    dynamic: '请改用静态模块导入。',
    large: '项目或编译结果超过大小限制。',
  };
  return { status: 'issue', issue: { kind, file, line, column, message: descriptions[kind] } };
}

export function resultLine({ kind, requestId, revision, message }, result) {
  const encode = body => JSON.stringify({
    version: 1, kind, requestId, revision, message: { type: 'result', ...body },
  });
  const line = encode(result);
  return (Buffer.byteLength(line) <= maxOutput ? line : encode(issue('large', message.entry))) + '\n';
}

// Keep at most one frame, including when the peer sends no delimiter. After
// overflow, discard through the next LF before attempting to parse again.
export async function* readFrames(stream) {
  const line = Buffer.allocUnsafe(maxInput);
  let used = 0;
  for await (const chunk of stream) {
    let start = 0;
    while (start < chunk.length) {
      const lf = chunk.indexOf(10, start);
      const end = lf === -1 ? chunk.length : lf;
      if (used + end - start <= maxInput) chunk.copy(line, used, start, end);
      used += end - start;
      if (lf === -1) break;
      const data = line.subarray(0, used);
      const valid = used > 0 && used <= maxInput && isUtf8(data);
      used = 0;
      start = lf + 1;
      if (!valid) continue;
      let frame;
      try {
        frame = JSON.parse(data.toString('utf8'));
      } catch {
        continue;
      }
      yield frame;
    }
  }
}
