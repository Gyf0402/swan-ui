import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createPublisher, published } from './publisher.mjs';

const sql = readFileSync(new URL('../../apps/api/internal/galleryread/queries/publish.sql', import.meta.url), 'utf8');
const unavailable = { message: 'Gallery publication unavailable' };

function work(extra) {
  return {
    id: 'sw-test', creator: '公开作者', published: 9, kind: 'component', origin: 'original',
    title: '按钮 🌙', description: 'Test "quoted" <&>', credit: 'Maker', author: '', category: 'buttons',
    tags: 'A, B', source: '', changes: '', format: 'html', license: 'MIT',
    ai: false, picture: true, hidden: false, ...extra,
  };
}

function state(extra) {
  return { revision: 0, hidden: [], picks: [], rank: [], works: [], refreshIn: null, ...extra };
}

function fixture(read, write = () => ({ rowCount: 1 })) {
  const calls = [];
  const db = { async query(...args) { calls.push(args); return write(calls.length); } };
  return { calls, current: createPublisher(db, read).current };
}

test('only the public edition reaches SQL and the stamp describes the exact UTF-8 payload', async () => {
  const row = work({ certified: false, price: 0, included: false, originalLicense: '', originalEdition: 7 });
  const edition = published({ ...row, owner: 'private', code: 'private', get draft() { throw Error(); } });
  assert.deepEqual(edition, row);
  const data = state({ hidden: ['badge'], picks: ['sw-test'], rank: ['sw-test'], works: [edition], refreshIn: 4 });
  const { calls, current } = fixture(() => data);
  const { refreshIn, ...projection } = data;
  const payload = JSON.stringify(projection);
  const digest = createHash('sha256').update(Buffer.from(payload, 'utf8')).digest();
  assert.deepEqual(await current(), { generation: 1, revision: 0, sha256: digest.toString('hex'), refreshIn });
  assert.deepEqual(calls, [[sql, [1, 0, digest, payload]]]);
});

test('countdown changes need no write, while same-revision edits and reversions advance generation', async () => {
  const data = state({ works: [work()], refreshIn: 7 });
  const { calls, current } = fixture(() => data, () => {
    data.refreshIn = 6;
    return { rowCount: 1 };
  });
  const first = await current();
  assert.equal(first.refreshIn, 6);
  for (const refreshIn of [6, 0, null, Number.MAX_SAFE_INTEGER]) {
    data.refreshIn = refreshIn;
    assert.deepEqual(await current(), { ...first, refreshIn });
  }
  assert.equal(calls.length, 1);
  data.rank.push('sw-test');
  const second = await current();
  assert.equal(second.generation, 2);
  assert.notEqual(second.sha256, first.sha256);
  data.rank.pop();
  assert.deepEqual(await current(), { ...first, generation: 3 });
  data.revision = Number.MAX_SAFE_INTEGER;
  assert.equal((await current()).generation, 4);
  assert.equal(calls.length, 4);
});

test('unknown, malformed, unpublished or private values fail before SQL', async () => {
  const injected = Object.defineProperty(work(), 'token', { value: 'private' });
  const getter = Object.defineProperty(work(), 'title', { enumerable: true, get() { return 'private'; } });
  const invalid = [
    null, new Error('private'), Promise.resolve(state()), state({ session: 'private' }),
    state({ works: [injected] }), state({ works: [getter] }), state({ works: [work(), work()] }),
    state({ picks: Object.assign(['badge'], { toJSON: () => ['private'] }) }),
    state({ rank: new Array(1) }), state({ revision: null }), state({ works: null }),
    state({ works: Array.from({ length: 4097 }, (_, i) => work({ id: 'sw-' + i })) }),
  ];
  for (const key of Object.keys(state())) {
    const data = state();
    delete data[key];
    invalid.push(data);
  }
  for (const key of ['revision', 'refreshIn']) {
    for (const value of [-1, 0.5, NaN, Infinity, 2 ** 53, '0', undefined]) invalid.push(state({ [key]: value }));
  }
  for (const key of ['hidden', 'picks', 'rank']) {
    for (const value of [null, '', [''], [1], [{}], ['\ud800'], ['\0']]) invalid.push(state({ [key]: value }));
  }
  for (const extra of [
    { code: 'private' }, { owner: 'private' }, { status: 'draft' }, { disabled: true }, { draft: true },
    { hidden: true }, { published: 0 }, { published: 2 ** 53 }, { kind: 'site' }, { id: 'badge' },
    { category: '' }, { title: undefined }, { creator: { account: 'private' } }, { ai: 1 },
    { certified: 1 }, { price: -1 }, { included: null }, { originalEdition: 1.5 }, { originalLicense: [] },
  ]) invalid.push(state({ works: [work(extra)] }));
  let data;
  const { calls, current } = fixture(() => data);
  for (data of invalid) await assert.rejects(current(), unavailable);
  assert.equal(calls.length, 0);
});

test('byte limits include JSON overhead, multibyte text and the restored countdown', async () => {
  const row = work({ description: '文' });
  const data = state({ works: [row] });
  const { calls, current } = fixture(() => data);
  row.description += 'a'.repeat((64 << 10) - Buffer.byteLength(JSON.stringify(row)));
  await current();
  row.description += 'b';
  await assert.rejects(current(), unavailable);
  data.works = [];
  data.hidden = ['文'];
  data.hidden[0] += 'x'.repeat((2 << 20) - Buffer.byteLength(JSON.stringify(data)));
  await current();
  data.hidden[0] += 'x';
  await assert.rejects(current(), unavailable);
  assert.equal(calls.length, 2);
});

test('database failures invalidate the previous stamp and consume the attempted generation', async () => {
  for (const failure of [
    () => { throw new Error('private database error'); },
    () => Promise.reject(new DOMException('timeout', 'TimeoutError')),
    () => ({ rowCount: 0 }), () => ({ rowCount: 2 }), () => ({ rowCount: '1' }),
  ]) {
    const data = state();
    const { current, calls } = fixture(() => data, n => n === 2 ? failure() : { rowCount: 1 });
    const first = await current();
    data.picks = ['badge'];
    await assert.rejects(current(), unavailable);
    data.picks = [];
    assert.deepEqual(await current(), { ...first, generation: 3 });
    assert.deepEqual(calls.map(([, params]) => params[0]), [1, 2, 3]);
  }
});

test('read errors and revision rollback cannot reuse the previous stamp', async () => {
  const data = state({ revision: 3 });
  let fail = false;
  const { calls, current } = fixture(() => {
    if (fail) throw new Error('private read error');
    return data;
  });
  const first = await current();
  fail = true;
  await assert.rejects(current(), unavailable);
  fail = false;
  assert.deepEqual(await current(), { ...first, generation: 2 });
  data.revision = 2;
  await assert.rejects(current(), unavailable);
  assert.equal(calls.length, 2);
});

test('a newer revision observed after writing raises the revision floor immediately', async () => {
  const data = state({ revision: 3 });
  const { current, calls } = fixture(() => data, () => {
    data.revision = 4;
    return { rowCount: 1 };
  });
  await assert.rejects(current(), unavailable);
  data.revision = 3;
  await assert.rejects(current(), unavailable);
  assert.equal(calls.length, 1);
  data.revision = 4;
  assert.equal((await current()).generation, 2);
});

test('an ambiguous commit never permits the earlier revision, even if the recheck fails', async () => {
  for (const lostResponse of [true, false]) {
    let data = state({ revision: 2 });
    const { current, calls } = fixture(() => data, n => {
      if (n === 2) {
        if (lostResponse) throw new Error('timeout');
        data = null;
      }
      return { rowCount: 1 };
    });
    await current();
    data = state({ revision: 3 });
    await assert.rejects(current(), unavailable);
    data = state({ revision: 2 });
    await assert.rejects(current(), unavailable);
    data = state({ revision: 3 });
    assert.equal((await current()).generation, 3);
    assert.deepEqual(calls.map(([, params]) => params[1]), [2, 3, 3]);
  }
});

test('concurrent calls serialize, reject in-flight changes, then publish only the latest edition once', async () => {
  const data = state({ works: [work()] });
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  const { current, calls } = fixture(() => data, async n => {
    if (n === 1) {
      started.resolve();
      await finish.promise;
    }
    return { rowCount: 1 };
  });
  const first = current();
  await started.promise;
  data.works[0].certified = true;
  const pending = [current(), current()];
  await Promise.resolve();
  assert.equal(calls.length, 1);
  finish.resolve();
  await assert.rejects(first, unavailable);
  const [second, third] = await Promise.all(pending);
  assert.equal(second.generation, 2);
  assert.deepEqual(third, second);
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(calls[1][1][3]).works, data.works);
});
