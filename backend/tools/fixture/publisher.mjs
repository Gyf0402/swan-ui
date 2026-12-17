import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../../apps/api/internal/galleryread/queries/publish.sql', import.meta.url), 'utf8');
const maxState = 2 << 20, maxWork = 64 << 10, maxWorks = 4096;
const stateFields = ['revision', 'hidden', 'picks', 'rank', 'works', 'refreshIn'];
const text = value => typeof value === 'string' && value.isWellFormed() && !value.includes('\0');
const flag = value => typeof value === 'boolean';
const count = value => Number.isSafeInteger(value) && value >= 0;
const required = {
  id: value => text(value) && value.startsWith('sw-') && value.length > 3,
  creator: text, published: value => count(value) && value > 0,
  kind: value => value === 'component', origin: text, title: text, description: text,
  credit: text, author: text, category: value => text(value) && value.length > 0,
  tags: text, source: text, changes: text, format: text, license: text,
  ai: flag, picture: flag, hidden: value => value === false,
};
const optional = {
  certified: flag, price: count, included: flag, originalLicense: text, originalEdition: count,
};
const fields = Object.keys({ ...required, ...optional });

function check(ok) {
  if (!ok) throw new Error('Invalid gallery publication');
}

function fieldValue(record, key) {
  const field = Object.getOwnPropertyDescriptor(record, key);
  check(field?.enumerable && Object.hasOwn(field, 'value'));
  return field.value;
}

// This is the only boundary that accepts studio records with extra fields.
export function published(work) {
  return Object.fromEntries(fields.filter(key => Object.hasOwn(work, key)).map(key => [key, fieldValue(work, key)]));
}

function record(input, keys) {
  check(input && Object.getPrototypeOf(input) === Object.prototype &&
    Reflect.ownKeys(input).every(key => keys.includes(key)));
}

function list(input, limit, project) {
  check(Array.isArray(input) && Object.getPrototypeOf(input) === Array.prototype &&
    input.length <= limit && Reflect.ownKeys(input).length === input.length + 1);
  return Array.from({ length: input.length }, (_, i) => project(fieldValue(input, i)));
}

function encode(input) {
  record(input, stateFields);
  const [revision, hidden, picks, rank, works, refreshIn] = stateFields.map(key => fieldValue(input, key));
  check(count(revision) && (refreshIn === null || count(refreshIn)));
  const seen = new Set();
  let bytes = 0;
  function ids(group) {
    return list(group, maxState / 4, id => {
      check(text(id) && id.length > 0);
      bytes += Buffer.byteLength(id);
      check(bytes <= maxState);
      return id;
    });
  }
  const rows = list(works, maxWorks, work => {
    record(work, fields);
    const row = published(work);
    for (const [key, valid] of Object.entries(required)) check(Object.hasOwn(row, key) && valid(row[key]));
    for (const [key, valid] of Object.entries(optional)) check(!Object.hasOwn(row, key) || valid(row[key]));
    check(Object.values(row).every(value => typeof value !== 'string' || value.length <= maxWork));
    check(!seen.has(row.id));
    seen.add(row.id);
    const size = Buffer.byteLength(JSON.stringify(row));
    bytes += size;
    check(size <= maxWork && bytes <= maxState);
    return row;
  });
  const payload = JSON.stringify({ revision, hidden: ids(hidden), picks: ids(picks), rank: ids(rank), works: rows });
  // The Go reader restores the countdown before applying the state byte limit.
  check(Buffer.byteLength(payload) + ',"refreshIn":'.length + String(refreshIn).length <= maxState);
  const digest = createHash('sha256').update(payload, 'utf8').digest();
  return { revision, refreshIn, payload, digest, sha256: digest.toString('hex') };
}

export function createPublisher(db, read) {
  let generation = 0, floor = 0, confirmed;
  let queue = Promise.resolve();

  function sample() {
    const next = encode(read());
    // Even a failed write or a failed delivery recheck cannot lower this floor.
    check(next.revision >= floor);
    floor = next.revision;
    return next;
  }

  async function publish() {
    try {
      const { revision, refreshIn, payload, digest, sha256 } = sample();
      if (sha256 === confirmed) return { generation, revision, sha256, refreshIn };

      // A timeout can leave a committed row. Never reuse an attempted generation.
      check(Number.isSafeInteger(++generation));
      const result = await db.query(sql, [generation, revision, digest, payload]);
      check(result.rowCount === 1);
      const latest = sample();
      check(latest.sha256 === sha256);
      confirmed = sha256;
      return { generation, revision, sha256, refreshIn: latest.refreshIn };
    } catch {
      confirmed = undefined;
      throw new Error('Gallery publication unavailable');
    }
  }

  return {
    current() {
      const result = queue.then(publish);
      queue = result.then(() => {}, () => {});
      return result;
    },
  };
}
