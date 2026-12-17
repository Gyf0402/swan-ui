import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import {
  StaticReleaseStore,
  createSyntheticRelease,
  sha256Hex,
  startStaticReleaseServer,
} from './release-store.mjs';

function httpGet(baseUrl, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const options = { method: 'GET', headers, agent: false, signal: AbortSignal.timeout(5000) };
    const req = request(`${baseUrl}${path}`, options, (res) => {
      const chunks = [];
      res.on('error', reject);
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

/**
 * Run a scenario against a fresh temp store + loopback server, then always close the
 * service and release the directory it created (on both pass and fail paths).
 */
async function withReleaseEnv(run) {
  const store = new StaticReleaseStore();
  const root = dirname(store.pointerPath);
  let server;
  try {
    server = await startStaticReleaseServer(store);
    return await run({ store, server });
  } finally {
    try {
      if (server) {
        await server.close();
        // Ask the same Node server about its state. Another process may already own the port.
        await assert.rejects(server.close(), { code: 'ERR_SERVER_NOT_RUNNING' });
      }
    } finally {
      store.cleanup();
      assert.equal(existsSync(root), false, 'temporary release directory must be released');
    }
  }
}

/** Open a tab against the current pointer and follow its entry script to the deferred chunk. */
async function openTab(baseUrl, release) {
  const html = await httpGet(baseUrl, '/', { 'Accept-Encoding': 'identity' });
  assert.equal(html.status, 200);
  assert.equal(html.headers['x-release-version'], release.version);
  assert.deepEqual(html.body, release.html);

  const page = html.body.toString('utf8');
  const entryPath = page.match(/src="([^"]+)"/)[1];
  const stylePath = page.match(/href="([^"]+)"/)[1];
  assert.equal(entryPath, release.entryPath);
  assert.equal(stylePath, release.cssPath);

  const entry = await httpGet(baseUrl, entryPath, { 'Accept-Encoding': 'identity' });
  assert.equal(entry.status, 200);
  assert.deepEqual(entry.body, release.files.get(entryPath));
  const lazyPath = entry.body.toString('utf8').match(/lazyChunk = "([^"]+)"/)[1];
  assert.equal(lazyPath, release.lazyPath);

  return { release, entryPath, stylePath, lazyPath };
}

/** Assert an already-open tab can still load its own CSS, entry and deferred chunk. */
async function assertDeferredAssets(baseUrl, tab) {
  const { release } = tab;
  for (const assetPath of [tab.stylePath, tab.entryPath, tab.lazyPath]) {
    const declared = release.assets.find((asset) => asset.path === assetPath);
    assert.ok(declared, `${assetPath} is not declared by ${release.version}`);
    assert.equal(basename(assetPath).split('.')[1], declared.sha256.slice(0, 10));

    const res = await httpGet(baseUrl, assetPath, { 'Accept-Encoding': 'identity' });
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], declared.mime);
    assert.match(res.headers['cache-control'], /immutable/);
    assert.deepEqual(res.body, release.files.get(assetPath));
    assert.equal(sha256Hex(res.body), declared.sha256);
  }
}

test('A -> B -> C then jumping straight back to A keeps three open tabs on their own chunks', async () => {
  await withReleaseEnv(async ({ store, server }) => {
    const relA = createSyntheticRelease('v1.0.0-A', { banner: 'Release A' });
    const relB = createSyntheticRelease('v1.1.0-B', { banner: 'Release B' });
    const relC = createSyntheticRelease('v1.2.0-C', { banner: 'Release C' });

    // The user keeps the old page open while A, B and C are published in sequence.
    store.publish(relA);
    const tabA = await openTab(server.baseUrl, relA);
    store.publish(relB);
    const tabB = await openTab(server.baseUrl, relB);
    store.publish(relC);
    const tabC = await openTab(server.baseUrl, relC);

    assert.deepEqual(store.currentState(), {
      current: relC.version,
      history: [relB.version, relA.version],
    });
    assert.notEqual(relA.lazyPath, relB.lazyPath);
    assert.notEqual(relB.lazyPath, relC.lazyPath);
    assert.notEqual(relA.entryPath, relC.entryPath);

    // Jump from C straight back to A, skipping B.
    assert.deepEqual(store.rollback(relA.version), {
      current: relA.version,
      history: [relC.version, relB.version],
    });

    const live = await httpGet(server.baseUrl, '/', { 'Accept-Encoding': 'identity' });
    assert.equal(live.status, 200);
    assert.equal(live.headers['x-release-version'], relA.version);
    assert.deepEqual(live.body, relA.html);

    // All three already-open pages still resolve their own deferred resources.
    for (const tab of [tabA, tabB, tabC]) await assertDeferredAssets(server.baseUrl, tab);
  });
});

test('switching back to a retained release serves that version entry and hash files', async () => {
  await withReleaseEnv(async ({ store, server }) => {
    const relA = createSyntheticRelease('v1.0.0-A');
    const relB = createSyntheticRelease('v1.1.0-B');
    const relC = createSyntheticRelease('v1.2.0-C');

    store.publish(relA);
    const tabA = await openTab(server.baseUrl, relA);
    store.publish(relB);
    const tabB = await openTab(server.baseUrl, relB);
    store.publish(relC);

    // Pick A explicitly, then pick the most recent retained version (C) with no argument.
    assert.equal(store.rollback(relA.version).current, relA.version);
    assert.deepEqual(store.rollback(), {
      current: relC.version,
      history: [relA.version, relB.version],
    });

    const live = await httpGet(server.baseUrl, '/', { 'Accept-Encoding': 'identity' });
    assert.equal(live.headers['x-release-version'], relC.version);
    assert.deepEqual(live.body, relC.html);
    const page = live.body.toString('utf8');
    assert.match(page, new RegExp(relC.entryPath));
    assert.doesNotMatch(page, new RegExp(relB.entryPath));

    // Entry HTML and manifest belong to C, and every hash file matches C's content.
    const manifest = JSON.parse(
      readFileSync(join(store.releasesDir, relC.version, 'manifest.json'), 'utf8')
    );
    assert.equal(manifest.version, relC.version);
    assert.equal(manifest.htmlSha256, sha256Hex(relC.html));
    assert.deepEqual(manifest.assets, relC.assets);
    assert.deepEqual(store.readAsset(relC.entryPath).body, relC.files.get(relC.entryPath));

    for (const asset of relC.assets) {
      const res = await httpGet(server.baseUrl, asset.path, { 'Accept-Encoding': 'identity' });
      assert.equal(res.status, 200);
      assert.equal(sha256Hex(res.body), asset.sha256);
      assert.equal(basename(asset.path).split('.')[1], asset.sha256.slice(0, 10));
    }

    // Tabs opened on B and A are still intact after the switch back to C.
    await assertDeferredAssets(server.baseUrl, tabA);
    await assertDeferredAssets(server.baseUrl, tabB);
  });
});

test('unknown targets and incomplete releases fail without touching the active page', async () => {
  await withReleaseEnv(async ({ store, server }) => {
    const relA = createSyntheticRelease('v1.0.0-A');
    const relB = createSyntheticRelease('v1.1.0-B');
    const relC = createSyntheticRelease('v1.2.0-C');

    // Nothing published yet: no retained version, no active page.
    assert.throws(() => store.rollback(), /No retained release available/);
    assert.equal(store.readCurrentHtml(), null);
    assert.equal((await httpGet(server.baseUrl, '/')).status, 503);

    store.publish(relA);
    store.publish(relB);
    store.publish(relC);
    const before = store.currentState();

    const assertPageUnchanged = async () => {
      assert.deepEqual(store.currentState(), before);
      const live = await httpGet(server.baseUrl, '/', { 'Accept-Encoding': 'identity' });
      assert.equal(live.status, 200);
      assert.equal(live.headers['x-release-version'], relC.version);
      assert.deepEqual(live.body, relC.html);
    };

    // 1. Unknown or malformed rollback targets are rejected before any file check.
    assert.throws(() => store.rollback('v9.9.9-Z'), /Unknown rollback target/);
    await assertPageUnchanged();
    assert.throws(() => store.rollback('../escape'), /Invalid release version/);
    await assertPageUnchanged();
    assert.throws(() => store.rollback('v1.0.0-A/../v1.2.0-C'), /Invalid release version/);
    await assertPageUnchanged();

    // 2. A release whose HTML no longer matches its manifest cannot be restored.
    const htmlA = join(store.releasesDir, relA.version, 'index.html');
    writeFileSync(htmlA, Buffer.concat([relA.html, Buffer.from('<!-- tampered -->')]));
    assert.throws(() => store.rollback(relA.version), /Rollback HTML checksum mismatch/);
    await assertPageUnchanged();

    // 3. A release with a corrupted hashed asset cannot be restored.
    writeFileSync(htmlA, relA.html);
    writeFileSync(join(store.assetsDir, basename(relA.lazyPath)), 'corrupted');
    assert.throws(() => store.rollback(relA.version), /missing or corrupted/);
    await assertPageUnchanged();

    // 4. A release directory missing its manifest is incomplete.
    rmSync(join(store.releasesDir, relB.version, 'manifest.json'));
    assert.throws(() => store.rollback(relB.version), /Rollback release is incomplete/);
    await assertPageUnchanged();

    // 5. Publishing an incomplete synthetic version also leaves the pointer alone.
    const broken = createSyntheticRelease('v1.3.0-broken');
    broken.files.delete(broken.lazyPath);
    assert.throws(() => store.publish(broken), /Missing asset file/);
    assert.equal(existsSync(join(store.releasesDir, broken.version)), false);
    await assertPageUnchanged();
  });
});

test('temporary loopback service and directory are released even when checks fail', async () => {
  await assert.rejects(
    withReleaseEnv(async ({ store }) => {
      store.publish(createSyntheticRelease('v1.0.0-A'));
      assert.fail('deliberate failure to exercise the cleanup path');
    }),
    /deliberate failure/
  );
});
