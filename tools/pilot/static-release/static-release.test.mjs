import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { request } from 'node:http';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import {
  StaticReleaseStore,
  createSyntheticRelease,
  startStaticReleaseServer,
} from './release-store.mjs';

function httpGet(baseUrl, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request(`${baseUrl}${path}`, { method: 'GET', headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('independent A -> B frontend update keeps open A tabs working without server restart', async () => {
  const store = new StaticReleaseStore();
  let server;
  try {
    server = await startStaticReleaseServer(store);
    const relA = createSyntheticRelease('v1.0.0-A', { banner: 'Release A' });
    const relB = createSyntheticRelease('v1.1.0-B', { banner: 'Release B' });

    // 1. Publish A and simulate an open tab holding A's HTML
    store.publish(relA);
    const tabA = await httpGet(server.baseUrl, '/', { 'Accept-Encoding': 'identity' });
    assert.equal(tabA.status, 200);
    assert.equal(tabA.headers['x-release-version'], 'v1.0.0-A');
    assert.match(tabA.body.toString('utf8'), new RegExp(relA.lazyPath));

    // 2. Publish B (uploads B hashed assets first, then atomically switches HTML)
    const stateAfterB = store.publish(relB);
    assert.equal(stateAfterB.current, 'v1.1.0-B');
    assert.deepEqual(stateAfterB.history, ['v1.0.0-A']);

    // 3. Already-open tab A can still lazy-load A's hashed JS chunk and CSS
    const lazyA = await httpGet(server.baseUrl, relA.lazyPath, { 'Accept-Encoding': 'identity' });
    assert.equal(lazyA.status, 200);
    assert.equal(lazyA.body.toString('utf8'), relA.files.get(relA.lazyPath).toString('utf8'));

    const cssA = await httpGet(server.baseUrl, relA.cssPath, { 'Accept-Encoding': 'identity' });
    assert.equal(cssA.status, 200);
    assert.equal(cssA.body.toString('utf8'), relA.files.get(relA.cssPath).toString('utf8'));

    // 4. Newly opened tab gets B and only references B's assets
    const tabB = await httpGet(server.baseUrl, '/', { 'Accept-Encoding': 'identity' });
    assert.equal(tabB.status, 200);
    assert.equal(tabB.headers['x-release-version'], 'v1.1.0-B');
    assert.match(tabB.body.toString('utf8'), new RegExp(relB.entryPath));
    assert.doesNotMatch(tabB.body.toString('utf8'), new RegExp(relA.entryPath));

    const lazyB = await httpGet(server.baseUrl, relB.lazyPath, { 'Accept-Encoding': 'identity' });
    assert.equal(lazyB.status, 200);
    assert.equal(lazyB.body.toString('utf8'), relB.files.get(relB.lazyPath).toString('utf8'));
  } finally {
    try { await server?.close(); } finally { store.cleanup(); }
  }
});

test('rejects incomplete or checksum-mismatched release and refuses overwriting hashed assets', async () => {
  const store = new StaticReleaseStore();
  try {
    const relA = createSyntheticRelease('v1.0.0-A');
    store.publish(relA);

    // Missing file referenced by manifest
    const missingFileRelease = createSyntheticRelease('v1.1.0-missing');
    missingFileRelease.files.delete(missingFileRelease.lazyPath);
    assert.throws(() => store.publish(missingFileRelease), /Missing asset file/);
    assert.equal(store.currentState().current, 'v1.0.0-A');

    // Checksum mismatch
    const badHashRelease = createSyntheticRelease('v1.1.0-badhash');
    badHashRelease.assets[0] = { ...badHashRelease.assets[0], sha256: '0'.repeat(64) };
    assert.throws(() => store.publish(badHashRelease), /checksum mismatch/i);
    assert.equal(store.currentState().current, 'v1.0.0-A');

    // Refuses to overwrite existing hashed asset with different content
    const collidingRelease = createSyntheticRelease('v1.1.0-collide');
    const target = join(store.assetsDir, basename(collidingRelease.cssPath));
    writeFileSync(target, 'occupied', { flag: 'wx' });
    assert.throws(() => store.publish(collidingRelease), /Refusing to overwrite/);
    assert.equal(store.readAsset(collidingRelease.cssPath).body.toString(), 'occupied');
    const invalid = createSyntheticRelease('B');
    invalid.html = Buffer.concat([invalid.html, Buffer.from('changed')]);
    assert.throws(() => store.publish(invalid), /HTML checksum/);
    assert.equal(store.readAsset(invalid.entryPath), null);
    assert.equal(store.currentState().current, 'v1.0.0-A');
  } finally {
    store.cleanup();
  }
});

test('rollback restores previous HTML while keeping both A and B hashed assets readable', async () => {
  const store = new StaticReleaseStore();
  let server;
  try {
    server = await startStaticReleaseServer(store);
    const relA = createSyntheticRelease('v1.0.0-A');
    const relB = createSyntheticRelease('v1.1.0-B');
    store.publish(relA);
    store.publish(relB);

    const rolled = store.rollback();
    assert.equal(rolled.current, 'v1.0.0-A');
    assert.deepEqual(rolled.history, ['v1.1.0-B']);

    const htmlRes = await httpGet(server.baseUrl, '/', { 'Accept-Encoding': 'identity' });
    assert.equal(htmlRes.headers['x-release-version'], 'v1.0.0-A');

    // Existing B tabs and restored A tabs both read their hashed assets
    const assetA = await httpGet(server.baseUrl, relA.lazyPath, { 'Accept-Encoding': 'identity' });
    const assetB = await httpGet(server.baseUrl, relB.lazyPath, { 'Accept-Encoding': 'identity' });
    assert.equal(assetA.status, 200);
    assert.equal(assetB.status, 200);
    assert.equal(assetA.body.toString('utf8'), relA.files.get(relA.lazyPath).toString('utf8'));
    assert.equal(assetB.body.toString('utf8'), relB.files.get(relB.lazyPath).toString('utf8'));
  } finally {
    try { await server?.close(); } finally { store.cleanup(); }
  }
});

test('plain vs gzip responses match decompressed content, cache headers, and MIME types', async () => {
  const store = new StaticReleaseStore();
  let server;
  try {
    server = await startStaticReleaseServer(store);
    const relA = createSyntheticRelease('v1.0.0-A');
    store.publish(relA);

    const targets = [
      { path: '/', mime: 'text/html; charset=utf-8', cache: 'no-cache, must-revalidate' },
      { path: relA.entryPath, mime: 'text/javascript; charset=utf-8', cache: 'public, max-age=31536000, immutable' },
      { path: relA.cssPath, mime: 'text/css; charset=utf-8', cache: 'public, max-age=31536000, immutable' },
    ];

    for (const target of targets) {
      const plain = await httpGet(server.baseUrl, target.path, { 'Accept-Encoding': 'identity' });
      const gz = await httpGet(server.baseUrl, target.path, { 'Accept-Encoding': 'gzip' });

      assert.equal(plain.status, 200);
      assert.equal(gz.status, 200);
      assert.equal(plain.headers['content-type'], target.mime);
      assert.equal(gz.headers['content-type'], target.mime);
      assert.equal(plain.headers['cache-control'], target.cache);
      assert.equal(gz.headers['cache-control'], target.cache);
      assert.equal(gz.headers['content-encoding'], 'gzip');
      assert.equal(gz.headers['vary'], 'Accept-Encoding');
      assert.deepEqual(gunzipSync(gz.body), plain.body);
    }
  } finally {
    try { await server?.close(); } finally { store.cleanup(); }
  }
});

test('core routes (API, MCP, private downloads, gated pages) bypass CDN shared caching', async () => {
  const store = new StaticReleaseStore();
  let server;
  try {
    server = await startStaticReleaseServer(store);
    store.publish(createSyntheticRelease('v1.0.0-A'));

    const corePaths = [
      '/api',
      '/downloads/private',
      '/api/health',
      '/mcp',
      '/downloads/private/sample.zip',
      '/dashboard',
      '/admin',
    ];

    for (const path of corePaths) {
      const res = await httpGet(server.baseUrl, path);
      assert.equal(res.status, 200);
      assert.equal(res.headers['x-served-by'], 'core-service');
      assert.equal(res.headers['cache-control'], 'private, no-store');
      const json = JSON.parse(res.body.toString('utf8'));
      assert.equal(json.handler, 'core');
      assert.equal(json.path, path);
    }
  } finally {
    try { await server?.close(); } finally { store.cleanup(); }
  }
});

test('versions remain immutable and a failed rollback leaves active HTML untouched', () => {
  const store = new StaticReleaseStore();
  try {
    const a = createSyntheticRelease('A');
    const b = createSyntheticRelease('B');
    store.publish(a);
    const before = store.publish(b);
    for (const version of ['A', 'B']) {
      assert.throws(() => store.publish(createSyntheticRelease(version, { banner: 'New' })), /already exists/);
    }
    assert.throws(() => store.rollback('B'), /Unknown rollback target/);
    assert.throws(() => store.rollback('unknown'), /Unknown rollback target/);
    assert.throws(() => store.publish({ ...a, version: 'invalid name' }), /Invalid release version/);
    writeFileSync(join(store.assetsDir, basename(a.lazyPath)), 'changed');
    assert.throws(() => store.rollback(), /missing or corrupted/);
    assert.deepEqual(store.currentState(), before);
    assert.deepEqual(store.readCurrentHtml().body, b.html);
  } finally {
    store.cleanup();
  }
});

test('signed-in pages keep their CSS, JS entry and deferred chunk after each switch', async () => {
  const store = new StaticReleaseStore();
  let server;
  try {
    server = await startStaticReleaseServer(store);
    const fetchTab = path => httpGet(server.baseUrl, path, { Cookie: 'demo=synthetic' });
    async function follow(html, release) {
      assert.deepEqual(html.body, release.html);
      const page = html.body.toString();
      const entryPath = page.match(/src="([^"]+)"/)[1];
      const stylePath = page.match(/href="([^"]+)"/)[1];
      const entry = await fetchTab(entryPath);
      assert.deepEqual(entry.body, release.files.get(release.entryPath));
      const lazyPath = entry.body.toString().match(/lazyChunk = "([^"]+)"/)[1];
      for (const path of [stylePath, entryPath, lazyPath]) {
        const res = await fetchTab(path);
        assert.equal(res.status, 200);
        assert.match(res.headers['cache-control'], /immutable/);
        assert.equal(res.headers['content-type'], release.assets.find(a => a.path === path).mime);
        assert.deepEqual(res.body, release.files.get(path));
      }
    }
    const a = createSyntheticRelease('A');
    const b = createSyntheticRelease('B');
    store.publish(a);
    const tabA = await fetchTab('/');
    store.publish(b);
    const tabB = await fetchTab('/');
    await follow(tabA, a);
    await follow(tabB, b);
    store.rollback();
    await follow(await fetchTab('/'), a);
    await follow(tabB, b);
    assert.equal((await fetchTab('/dashboard')).headers['cache-control'], 'private, no-store');
  } finally {
    try { await server?.close(); } finally { store.cleanup(); }
  }
});
