import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { parse } from 'acorn';
import { compile } from './bundle.mjs';
import { createService } from './main.mjs';
import { readFrames, requestType, resultLine } from './protocol.mjs';

function request(requestId = 'edit-1', content = 'export default () => <b>Swan sample</b>') {
  return {
    version: 1, kind: 'studio', requestId, revision: 1,
    message: {
      type: 'compile', deadlineMs: Date.now() + 10_000, entry: 'Main.tsx',
      files: [{ path: 'Main.tsx', content }], dependencies: [],
    },
  };
}

function transact(frames) {
  const child = spawnSync(process.execPath, ['main.mjs'], {
    cwd: import.meta.dirname, encoding: 'utf8', windowsHide: true, timeout: 15_000,
    env: process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {},
    input: frames.map(frame => JSON.stringify(frame) + '\n').join(''),
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0);
  assert.equal(child.stderr, '');
  assert.ok(child.stdout.endsWith('\n'));
  return child.stdout.slice(0, -1).split('\n').map(line => JSON.parse(line));
}

async function bundle(content, other = []) {
  const { message } = request('sample', content);
  message.files.push(...other);
  return compile(message, new AbortController().signal);
}

test('real pipes emit only v1 results and preserve an ESM default export without running the source', () => {
  const [result] = transact([request('single', `
    console.error('synthetic marker')
    throw Error('must never run')
    export default () => <b>Swan sample</b>
  `)]);
  const { artifact } = result.message;
  assert.deepEqual(result, {
    version: 1, kind: 'studio', requestId: 'single', revision: 1,
    message: { type: 'result', status: 'ok', artifact },
  });
  assert.equal(artifact.styles, '');
  assert.match(artifact.code, /Swan sample/);
  assert.match(artifact.code, /must never run/);
  assert.doesNotMatch(artifact.code, /<b>|sourceMappingURL/);
  const { body } = parse(artifact.code, { sourceType: 'module', ecmaVersion: 'latest' });
  assert.equal(body[0].source.value, 'react/jsx-runtime');
  assert.equal(body.at(-1).specifiers[0].exported.name, 'default');
});

test('nested TSX, local JSON and CSS bundle together with only external React imports', async () => {
  const result = await bundle(`
    import { createRoot } from 'react-dom/client'
    import { Label } from './ui'
    import './theme.css'
    createRoot(document.body).render(<Label />)
  `, [
    { path: 'ui/index.tsx', content: `
      import { useState } from 'react'
      import data from '../labels.json'
      export function Label() {
        const [text] = useState<string>(data.text)
        return <strong>{text}</strong>
      }
    ` },
    { path: 'labels.json', content: '{"text":"Synthetic nested label"}' },
    { path: 'theme.css', content: 'strong { color: red }' },
  ]);
  assert.equal(result.status, 'ok');
  assert.match(result.artifact.code, /Synthetic nested label/);
  assert.match(result.artifact.styles, /color: red/);
  const { body } = parse(result.artifact.code, { sourceType: 'module', ecmaVersion: 'latest' });
  const imports = body.filter(node => node.type === 'ImportDeclaration').map(node => node.source.value);
  assert.deepEqual(new Set(imports), new Set(['react', 'react-dom/client', 'react/jsx-runtime']));
});

test('a missing file never falls through to disk, network, glob expansion or a package resolver', async () => {
  for (const [source, kind] of [
    ["import './package.json'", 'module'],
    ["import './unknown'", 'module'],
    ["import '../main.mjs'", 'module'],
    ["import '/Main.tsx'", 'module'],
    ["import 'node:fs'", 'module'],
    ["import 'react/private'", 'module'],
    ["import 'https://synthetic.invalid/code.js'", 'remote'],
    ["import('./' + name + '.js')", 'dynamic'],
    ["require('./' + name + '.js')", 'dynamic'],
    ["require.resolve('react')", 'dynamic'],
    ["import('react')", 'dynamic'],
  ]) {
    const result = await bundle(source);
    assert.equal(result.status, 'issue');
    assert.equal(result.issue.kind, kind);
    assert.equal(result.issue.file, 'Main.tsx');
    assert.doesNotMatch(result.issue.message, /package|invalid|source|node:|react/);
  }
  const css = await bundle("import './a.css'", [
    { path: 'a.css', content: 'body{background:url(https://synthetic.invalid)}' },
  ]);
  assert.equal(css.issue.kind, 'remote');
  assert.equal(css.issue.file, 'a.css');
});

test('diagnostics locate the submitted virtual file and omit raw identifiers or errors', async () => {
  const result = await bundle("import './Card'", [
    { path: 'Card.tsx', content: 'const syntheticMarker = 1\nconst x = ;' },
  ]);
  assert.equal(result.status, 'issue');
  assert.equal(result.issue.kind, 'syntax');
  assert.equal(result.issue.file, 'Card.tsx');
  assert.equal(result.issue.line, 2);
  assert.equal(result.issue.column, 11);
  assert.doesNotMatch(JSON.stringify(result), /syntheticMarker|esbuild|[\\/]/);
});

test('the reader bounds partial lines, rejects malformed UTF-8 and JSON, then resynchronizes', async () => {
  const valid = request('valid', 'export const name = "天鹅"');
  const bytes = Buffer.from(JSON.stringify(valid) + '\r\n');
  const split = bytes.indexOf('天') + 1;
  const stream = Readable.from([
    Buffer.alloc(2 * 1024 * 1024, 32), Buffer.from('{}\n'),
    Buffer.from([34, 255, 34, 10]), Buffer.from('bad\n'),
    bytes.subarray(0, split), bytes.subarray(split), Buffer.from('{"incomplete":true}'),
  ]);
  assert.deepEqual(await Array.fromAsync(readFrames(stream)), [valid]);
});

test('closed v1 shapes and independent byte and file limits', () => {
  const frame = request();
  const { files } = frame.message;
  assert.equal(requestType(frame), 'compile');
  assert.equal(requestType({ ...frame, version: 2 }), 'drop');
  assert.equal(requestType({ ...frame, requestId: '../invalid' }), 'drop');
  assert.equal(requestType({ ...frame, revision: 1.5 }), 'drop');
  assert.equal(requestType({ ...frame, extra: true }), 'reject');
  for (const invalid of [
    { extra: true }, { dependencies: [{}] }, { deadlineMs: Number.MAX_SAFE_INTEGER + 1 },
    { files: [...files, { path: 'MAIN.tsx', content: '' }] },
    { files: [...files, { path: '../Main.tsx', content: '' }] },
    { files: [{ ...files[0], content: '\ud800' }] },
    { files: [{ ...files[0], extra: true }] },
    { files: [files[0], ...Array.from({ length: 128 }, (_, i) => ({ path: i + '.ts', content: '' }))] },
    { entry: 'main.tsx' },
  ]) {
    assert.equal(requestType({ ...frame, message: { ...frame.message, ...invalid } }), 'reject');
  }
  assert.equal(requestType(request('big', '鹅'.repeat(350_000))), 'large');
  const line = resultLine(frame, { status: 'ok', artifact: { code: '"'.repeat(2 ** 21), styles: '' } });
  assert.equal(JSON.parse(line).message.issue.kind, 'large');
});

test('a batch has two slots, rejects snapshot, deduplicates and only cancels exact matches', () => {
  const one = request('one');
  const cancel = { ...one, message: { type: 'cancel' } };
  const expired = request('expired');
  expired.message.deadlineMs = 1;
  const results = transact([
    { ...request('snap'), kind: 'snapshot' }, expired,
    { ...request('bad'), unexpected: 'synthetic marker' },
    one, one, request('two'), { ...cancel, revision: 2 }, { ...cancel, kind: 'snapshot' },
    request('three'), cancel, request('four'),
  ]);
  assert.equal(results.length, 6);
  assert.deepEqual(Object.fromEntries(results.map(r => [r.requestId, r.message.status])), {
    snap: 'unavailable', expired: 'timeout', bad: 'unavailable', two: 'ok', three: 'busy', four: 'ok',
  });
  assert.doesNotMatch(JSON.stringify(results), /synthetic marker/);
});

test('a running deadline aborts work, hides late success and permits retry after a failure', async () => {
  const replies = [];
  const task = Promise.withResolvers();
  const completed = Promise.withResolvers();
  let signal;
  const accept = createService((frame, result) => {
    replies.push(result);
    completed.resolve();
  }, (_message, current) => {
    if (signal) throw Error('synthetic failure');
    signal = current;
    return task.promise;
  });
  const frame = request();
  frame.message.deadlineMs = Date.now() + 30;
  accept(frame);
  await completed.promise;
  assert.equal(signal.aborted, true);
  task.resolve({ status: 'ok' });
  await task.promise;
  accept(request('retry'));
  assert.deepEqual(replies, [{ status: 'timeout' }, { status: 'unavailable' }]);
});
