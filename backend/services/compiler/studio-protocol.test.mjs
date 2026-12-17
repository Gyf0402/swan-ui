import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { buildProject } from '../../../prototype/src/compile-project.mjs';
import {
  decodeStudioRequest, decodeStudioResult, encodeStudioRequest, encodeStudioResult,
  maxStudioRequest, maxStudioResult,
} from './studio-protocol.mjs';

const id = '0123456789abcdef'.repeat(2);
const invalid = { message: 'Invalid studio compiler frame' };
const args = ['--max-old-space-size=256', 'studio-child.mjs'];
const options = {
  cwd: import.meta.dirname, windowsHide: true, timeout: 30_000,
  env: {
    ...(process.platform === 'win32' && { SystemRoot: process.env.SystemRoot }),
    GOMAXPROCS: '2', GOMEMLIMIT: '256MiB',
  },
};

function project(content, ...others) {
  return { entry: 'Main.tsx', files: [{ path: 'Main.tsx', content }, ...others] };
}

function transact(input, expectedStatus) {
  const child = spawnSync(process.execPath, args, { ...options, input, maxBuffer: maxStudioResult + 1 });
  assert.ifError(child.error);
  assert.equal(child.status, expectedStatus);
  assert.equal(child.stderr.length, 0);
  return child.stdout;
}

test('request frames use the studio virtual project limits and a single UTF-8 line', () => {
  const large = project('鹅'.repeat(66_000) + '\t'.repeat(30_000));
  const bytes = encodeStudioRequest(id, large);
  assert.ok(Buffer.isBuffer(bytes));
  assert.equal(bytes.indexOf(10), bytes.length - 1);
  assert.deepEqual(decodeStudioRequest(bytes.subarray(0, -1)), { version: 1, id, project: large });

  const good = project('export default 1');
  const [file] = good.files;
  for (const value of [
    { ...good, dependencies: [] }, { ...good, files: [{ ...file, extra: true }] },
    { ...good, entry: 'main.tsx' }, project('', { ...file, path: 'MAIN.tsx' }),
    project('', { ...file, path: 'Main.tsx/child.js' }), project('', { ...file, path: '../outside.ts' }),
    project('', { ...file, path: 'node_modules/a.js' }), project('', { ...file, path: 'package.json' }),
    project('', ...Array.from({ length: 12 }, (_, i) => ({ path: i + '.css', content: '' }))),
    project('\x00'), project('\ud800'), project('a'.repeat(96_001)), project('\t'.repeat(64_000)),
  ]) {
    assert.throws(() => encodeStudioRequest(id, value), invalid);
    const line = Buffer.from(JSON.stringify({ version: 1, id, project: value }));
    assert.throws(() => decodeStudioRequest(line), invalid);
  }
  for (const badId of [id.toUpperCase(), id.slice(1), id + 'a', [id], null]) {
    assert.throws(() => encodeStudioRequest(badId, good), invalid);
  }
});

test('a real child preserves the studio bundle, runtime, Tailwind, source lines and guards', async () => {
  const sample = {
    entry: 'index.html',
    files: [
      { path: 'index.html', content: '<body class="grid"><main></main><script src="ui/Main.tsx"></script>' +
        '<script>console.error("never execute"); throw Error("synthetic marker")</script></body>' },
      { path: 'ui/Main.tsx', content: [
        'import { Card } from "./Card"',
        'import "../theme.css"',
        'import "motion/react"; import "motion"; import "lucide-react"',
        'export default function Main(){ return <Card/> }',
      ].join('\n') },
      { path: 'ui/Card.tsx', content: [
        'import data from "../text.json"',
        'export function Card(){ for (let i=0; i<2; i++) console.log(i)',
        '  return <p className="flex">{data.text}</p> }',
      ].join('\n') },
      { path: 'text.json', content: '{"text":"合成项目"}' },
      { path: 'theme.css', content: 'p { color: red }' },
    ],
  };
  const bytes = transact(encodeStudioRequest(id, sample), 0);
  assert.equal(bytes.indexOf(10), bytes.length - 1);
  const result = decodeStudioResult(bytes.subarray(0, -1), id);
  assert.deepEqual(result, structuredClone(await buildProject(sample)));
  assert.match(result.tailwind, /\.flex\b/);
  assert.match(result.bundle.css, /color: red/);
  assert.ok(result.bundle.deps.includes('lucide-react'));
  const card = result.bundle.modules.find(mod => mod.key === 'ui/Card.tsx');
  assert.equal(card.paths['../text.json'], 'text.json');
  assert.ok(card.lines.includes(3));
  assert.match(card.code, /for \([^\n]+\)\s*\{__swanGuard\(\);/);
  assert.match(result.bundle.modules.find(mod => mod.key.startsWith('#inline')).code, /synthetic marker/);
});

test('one child accepts successive requests, including structured issues, without sharing files', async t => {
  const child = spawn(process.execPath, args, options);
  t.after(() => child.kill());
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let errors = 0;
  child.stderr.on('data', chunk => { errors += chunk.length; });
  const samples = [
    [project('import "./标题"', { path: '标题.ts', content: 'const x = 1\nconst y = ;' }), 'syntax'],
    [project('import "./标题"'), 'module'],
    [project('import("./local")'), 'dynamic'],
    [project('fetch("synthetic")'), 'unsafe'],
    [project('', { path: 'theme.css', content: 'body { background:url(https://example.invalid) }' }), 'remote'],
    [{ entry: 'index.html', files: [{ path: 'index.html', content: '<script>1</script>'.repeat(26) }] }, 'large'],
    [project('/*' + '鹅'.repeat(95_996) + '*/'), undefined],
  ];
  for (const [i, [sample, kind]] of samples.entries()) {
    const current = i.toString(16).padStart(32, '0');
    const bytes = encodeStudioRequest(current, sample);
    const cut = Math.max(1, bytes.indexOf('标') + 1);
    child.stdin.write(bytes.subarray(0, cut));
    child.stdin.write(bytes.subarray(cut));
    const { value, done } = await lines.next();
    assert.equal(done, false);
    const result = decodeStudioResult(Buffer.from(value), current);
    assert.equal(result.issue?.kind, kind);
    assert.deepEqual(result, structuredClone(await buildProject(sample)));
  }
  child.stdin.end();
  assert.equal((await lines.next()).done, true);
  assert.deepEqual(await closed, [0, null]);
  assert.equal(errors, 0);
});

test('truncated, invalid and overlapping requests close the pipe without output', () => {
  const bytes = encodeStudioRequest(id, project('synthetic marker'));
  const broken = Buffer.from(bytes);
  broken[broken.indexOf('marker')] = 255;
  for (const input of [
    bytes.subarray(0, -1), broken, Buffer.from('{"synthetic marker"\n'),
    Buffer.from(bytes.toString().replace('"version":1', '"version":2,"version":1')),
    Buffer.from(bytes.toString().replace('"version":1', '"version":1,"unexpected":true')),
    Buffer.concat([bytes, bytes]),
  ]) assert.equal(transact(input, 1).length, 0);
});

test('a full input buffer without LF or a broken output pipe terminates the child before EOF', async t => {
  for (const brokenOutput of [false, true]) {
    const child = spawn(process.execPath, args, options);
    t.after(() => child.kill());
    const closed = once(child, 'close');
    let output = 0;
    child.stderr.on('data', chunk => { output += chunk.length; });
    child.stdout.on('data', chunk => { output += chunk.length; });
    if (brokenOutput) child.stdout.destroy();
    const request = encodeStudioRequest(id, project('export default 1'));
    child.stdin.write(brokenOutput ? request : Buffer.alloc(maxStudioRequest + 1, 32));
    assert.deepEqual(await closed, [1, null]);
    assert.equal(output, 0);
  }
});

test('failed, uncorrelated, malformed or oversized results expose only a generic error', async () => {
  const result = await buildProject(project('const synthetic = 1'));
  const frame = { version: 1, id, result };
  const { bundle, kit } = result;
  const [mod] = bundle.modules;
  const issue = { kind: 'syntax', file: 'Main.tsx', line: 1, column: 1, message: '' };
  const failure = encodeStudioResult(id);
  assert.deepEqual(JSON.parse(failure), { version: 1, id, failed: true });
  assert.throws(() => decodeStudioResult(failure.subarray(0, -1), id), invalid);
  for (const change of [
    { version: 2 }, { id: '0'.repeat(32) }, { failed: true }, { extra: 'synthetic marker' },
    { result: { issue: { ...issue, line: 0 } } }, { result: { issue: { ...issue, file: '../outside.ts' } } },
    { result: { ...result, issue } }, { result: { ...result, kit: { ...kit, code: 'changed' } } },
    { result: { ...result, tailwind: [] } },
    { result: { ...result, bundle: { ...bundle, markup: null } } },
    { result: { ...result, bundle: { ...bundle, deps: ['node:fs'] } } },
    { result: { ...result, bundle: { ...bundle, modules: [{ ...mod, lines: [0] }] } } },
    { result: { ...result, bundle: { ...bundle, modules: [{ ...mod, paths: { x: 'missing' } }] } } },
  ]) {
    const line = Buffer.from(JSON.stringify({ ...frame, ...change }));
    assert.throws(() => decodeStudioResult(line, id), invalid);
  }
  for (const line of [
    Buffer.from('{"synthetic marker"'), Buffer.from([255]), encodeStudioResult(id, result),
    Buffer.alloc(maxStudioResult + 1, 32),
  ]) assert.throws(() => decodeStudioResult(line, id), invalid);
  const room = maxStudioResult - (encodeStudioResult(id, result).length - 1);
  const tailwind = '鹅'.repeat(Math.floor(room / 3)) + 'x'.repeat(room % 3);
  const full = encodeStudioResult(id, { ...result, tailwind });
  assert.equal(full.length, maxStudioResult + 1);
  assert.equal(decodeStudioResult(full.subarray(0, -1), id).tailwind.length, tailwind.length);
  assert.throws(() => encodeStudioResult(id, { ...result, tailwind: tailwind + 'x' }), invalid);
});
