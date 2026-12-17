// This module is called only after run.mjs has verified a fresh loopback cluster.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const publish = readFileSync(new URL('../../apps/api/internal/galleryread/queries/publish.sql',import.meta.url),'utf8');
const read = readFileSync(new URL('../../apps/api/internal/galleryread/queries/current.sql',import.meta.url),'utf8');
function digest(text) { return createHash('sha256').update(text).digest(); }

async function denied(client, queries) {
  for (const query of queries) await assert.rejects(client.query(query), { code:'42501' });
}

export async function prepareGallery({ db, connect, reader, writer }) {
  assert.match(reader.user, /^reader_[a-f0-9]{16}$/);
  assert.match(writer.user, /^publisher_[a-f0-9]{16}$/);
  assert.match(writer.password, /^[a-f0-9]{64}$/);
  // Reader has no write grant. Publisher accesses only the public projection,
  // never the publication source or the independently approved compiler input.
  await db.query(`CREATE ROLE ${writer.user} LOGIN PASSWORD '${writer.password}';
    GRANT USAGE ON SCHEMA swan TO ${writer.user};
    GRANT SELECT ON swan.published_gallery TO ${reader.user};
    GRANT SELECT (singleton, generation, revision),
      INSERT (generation, revision, digest, payload),
      UPDATE (generation, revision, digest, payload)
      ON TABLE swan.gallery_release TO ${writer.user};`);
  await connect(reader, async client => {
    assert.equal((await client.query(read,[1,0,'0'.repeat(64)])).rowCount,0);
    await denied(client,[
      'SELECT * FROM swan.gallery_release',
      'UPDATE swan.published_gallery SET revision=revision',
      'UPDATE swan.gallery_release SET payload=payload',
      'DELETE FROM swan.published_gallery',
    ]);
  });
  await connect(writer, async client => {
    await denied(client,[
      'SELECT payload FROM swan.gallery_release', 'SELECT digest FROM swan.gallery_release',
      'SELECT * FROM swan.resources', 'SELECT * FROM swan.published_resources',
      'SELECT * FROM swan.published_gallery', 'DELETE FROM swan.gallery_release',
      'UPDATE swan.gallery_release SET singleton=singleton',
      'CREATE TABLE swan.denied (id int)', 'CREATE TEMP TABLE denied (id int)',
    ]);
    await client.query('BEGIN');
    try {
      const payload = JSON.stringify({revision:3,hidden:[],picks:[],rank:[],works:[]});
      const hash = digest(payload);
      const set = (generation,revision,raw=payload) => client.query(publish,[generation,revision,digest(raw),raw]);
      assert.equal((await set(1,3)).rowCount,1);
      assert.equal((await set(1,3)).rowCount,0);
      assert.equal((await set(3,3)).rowCount,1);
      assert.equal((await set(2,3)).rowCount,0);
      assert.equal((await set(4,2,payload.replace('"revision":3','"revision":2'))).rowCount,0);
      const sameRevision = payload.replace('"hidden":[]','"hidden":["switch"]');
      assert.equal((await set(5,3,sameRevision)).rowCount,1);
      assert.equal((await client.query('SELECT generation FROM swan.gallery_release')).rows[0].generation,'5');
      for (const args of [
        [6,3,Buffer.alloc(32),payload], [6,4,hash,payload],
        [6,3,digest('{}'),'{}'], [6,3,digest(payload.slice(0,-1)+',"extra":true}'),payload.slice(0,-1)+',"extra":true}'],
      ]) {
        await client.query('SAVEPOINT bad_release');
        await assert.rejects(client.query(publish,args),{ code:'23514' });
        await client.query('ROLLBACK TO SAVEPOINT bad_release');
      }
    } finally {
      await client.query('ROLLBACK');
    }
  });
  assert.equal((await db.query('SELECT * FROM swan.published_gallery')).rowCount,0);
  console.log('Gallery roles, monotonic updates, content checks and rollback passed.');
}

// Only the parent of the freshly created fixture can revoke and restore these
// grants. There is no network endpoint for failure injection or role changes.
export async function verifyFailures(db, port, reader, writer) {
  assert.match(reader, /^reader_[a-f0-9]{16}$/);
  assert.match(writer, /^publisher_[a-f0-9]{16}$/);
  assert(Number.isInteger(port) && port > 1023 && port < 65536);
  const origin = 'http://127.0.0.1:' + port;
  const headers = { Origin:origin, 'Content-Type':'application/json', 'Sec-Fetch-Site':'same-origin' };
  async function call(path, method='GET', body, status=200) {
    const r = await fetch(origin + path, {method,headers,redirect:'error',signal:AbortSignal.timeout(8000),
      body:body && JSON.stringify(body)});
    assert.equal(r.status, status);
    assert.equal(r.headers.get('x-swan-handler'), path.startsWith('/api/gallery') ? 'go' : 'node');
    if (path==='/api/login') {
      const cookies=r.headers.getSetCookie();
      assert.equal(cookies.length,1);
      headers.Cookie=cookies[0].split(';')[0];
    }
    const result = await r.json();
    if (status===503) {
      assert.equal(r.headers.get('cache-control'),'no-store');
      assert(typeof result.error==='string' && Object.keys(result).length===1);
    }
    return result;
  }
  const page = (status=200) => call('/api/gallery?group=glass','GET',undefined,status);
  const generation = async () => Number((await db.query('SELECT generation FROM swan.gallery_release')).rows[0]?.generation);
  const has = r => r.items.some(item=>item.id==='switch');
  const publishSwitch = published => call('/api/admin/resources','PATCH',{ids:['switch'],published});
  const login = await call('/api/login','POST',{preview:'operator'});
  assert(login.user?.id);
  headers['X-Swan-Account']=login.user.id;
  const first = await page();
  assert(has(first));
  const start = await generation();
  assert((await Promise.all(Array.from({length:6},()=>page()))).every(has));
  assert.equal(await generation(),start);

  // No cached or unreviewed response if the reader loses access.
  await db.query('REVOKE SELECT ON swan.published_gallery FROM '+reader);
  try { await page(503); }
  finally { await db.query('GRANT SELECT ON swan.published_gallery TO '+reader); }
  assert(has(await page()));
  // A valid digest under the wrong generation must not be delivered either.
  await db.query('UPDATE swan.gallery_release SET generation=generation+1');
  try { await page(503); }
  finally { await db.query('UPDATE swan.gallery_release SET generation=$1',[start]); }
  assert(has(await page()));

  await db.query('REVOKE UPDATE (payload) ON swan.gallery_release FROM '+writer);
  try {
    await publishSwitch(false);
    await page(503);
    assert.equal(await generation(),start);
  } finally { await db.query('GRANT UPDATE (payload) ON swan.gallery_release TO '+writer); }
  const hidden = await page();
  assert(!has(hidden) && hidden.revision > first.revision && hidden.total === first.total-1);
  const after = await generation();
  assert(after > start);
  assert((await Promise.all(Array.from({length:6},()=>page()))).every(row=>!has(row)));
  assert.equal(await generation(),after);
  await publishSwitch(true);
  const restored = await page();
  assert(has(restored) && restored.total===first.total && restored.revision>hidden.revision);
  assert((await generation())>after);
  await call('/api/logout','POST',{});
  console.log('Site PG verified. Lost grants and wrong generation return 503. Withdrawal, recovery and deduplication passed.');
}
