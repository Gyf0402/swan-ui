import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import { projectIssue, validEntry, validPath } from '../../../liquid-glass/src/site/space/lab-project.ts';

// The studio project serializer allows 128,000 UTF-16 code units. Reserve
// three UTF-8 bytes per unit plus the envelope. Neither limit includes LF.
export const maxStudioRequest = 384 * 1024;
export const maxStudioResult = 8 * 1024 * 1024;

const string = value => typeof value === 'string';
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value, check) => Array.isArray(value) && value.every(check);
const positive = value => Number.isSafeInteger(value) && value > 0;
const validId = value => string(value) && /^[a-f0-9]{32}$/.test(value);
const moduleKey = key => validPath(key) || (string(key) && /^#inline\d+\.js$/.test(key));
const runtimeImports = new Set([
  'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', 'motion', 'motion/react',
  'framer-motion', 'lucide-react', 'clsx', 'tailwind-merge', '@/lib/utils',
]);

function exact(value, keys) {
  return record(value) && Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}

function invalid() {
  throw new Error('Invalid studio compiler frame');
}

function parse(line, limit) {
  if (!Buffer.isBuffer(line) || !line.length || line.length > limit || !isUtf8(line)) invalid();
  try {
    // Both peers use JSON.stringify. Reject duplicate fields, embedded line
    // breaks and trailing bytes instead of silently accepting ambiguous data.
    const text = line.toString('utf8');
    const frame = JSON.parse(text);
    if (JSON.stringify(frame) === text) return frame;
  } catch {
    // Parser errors can include input fragments.
  }
  invalid();
}

function encode(frame, limit) {
  const line = JSON.stringify(frame);
  if (Buffer.byteLength(line) > limit) invalid();
  return Buffer.from(line + '\n');
}

function checkRequest(frame) {
  if (!exact(frame, ['version', 'id', 'project']) || frame.version !== 1 || !validId(frame.id)) invalid();
  const { project } = frame;
  if (!exact(project, ['entry', 'files']) || projectIssue(project) ||
      !project.files.every(file => exact(file, ['path', 'content']) && file.content.isWellFormed())) invalid();
  return frame;
}

export function encodeStudioRequest(id, project) {
  return encode(checkRequest({ version: 1, id, project }), maxStudioRequest);
}

export function decodeStudioRequest(line) {
  return checkRequest(parse(line, maxStudioRequest));
}

function validIssue(issue) {
  return exact(issue, ['kind', 'file', 'line', 'column', 'message']) &&
    ['syntax', 'module', 'remote', 'dynamic', 'large', 'unsafe'].includes(issue.kind) &&
    validPath(issue.file) && positive(issue.line) && positive(issue.column) &&
    string(issue.message) && issue.message.length <= 240;
}

function validModule(mod) {
  return exact(mod, ['key', 'path', 'paths', 'lines', 'code']) && moduleKey(mod.key) &&
    validPath(mod.path) && record(mod.paths) && list(mod.lines, positive) && mod.lines.length > 0 &&
    string(mod.code);
}

function validBundle(bundle) {
  if (!exact(bundle, ['entry', 'markup', 'modules', 'css', 'deps']) ||
      !validPath(bundle.entry) || !validEntry(bundle.entry) || !string(bundle.css) ||
      !list(bundle.deps, dep => runtimeImports.has(dep)) || new Set(bundle.deps).size !== bundle.deps.length ||
      !list(bundle.modules, validModule) || bundle.modules.length > 26) return false;
  const { markup, modules, deps } = bundle;
  const keys = new Set(modules.map(mod => mod.key));
  return exact(markup, ['markup', 'bodyClass', 'bodyStyle', 'parts', 'scripts', 'styles']) &&
    string(markup.markup) && string(markup.bodyClass) && string(markup.bodyStyle) &&
    list(markup.parts, string) && list(markup.styles, validPath) &&
    list(markup.scripts, key => keys.has(key)) && keys.size === modules.length &&
    modules.every(mod => Object.values(mod.paths).every(target => keys.has(target) || deps.includes(target)));
}

function validResult(result) {
  if (exact(result, ['issue'])) return validIssue(result.issue);
  if (!exact(result, ['bundle', 'kit', 'tailwind'])) return false;
  const { bundle, kit, tailwind } = result;
  return validBundle(bundle) && string(tailwind) && exact(kit, ['code', 'id']) && string(kit.code) &&
    kit.id === createHash('sha256').update(kit.code).digest('hex');
}

export function encodeStudioResult(id, result) {
  if (!validId(id)) invalid();
  if (result === undefined) return encode({ version: 1, id, failed: true }, maxStudioResult);
  if (!validResult(result)) invalid();
  return encode({ version: 1, id, result }, maxStudioResult);
}

export function decodeStudioResult(line, id) {
  const frame = parse(line, maxStudioResult);
  if (!validId(id) || !exact(frame, ['version', 'id', 'result']) || frame.version !== 1 ||
      frame.id !== id || !validResult(frame.result)) invalid();
  return frame.result;
}
