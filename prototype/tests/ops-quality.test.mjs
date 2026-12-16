import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { openOperations } from '../src/operations.mjs'
import { opsRoles } from '../src/ops-roles.mjs'
import {
  accessibilityAudit, canonicalQualityUrl, generateQualitySignals, normalizeQualityResource,
  opsQuality, qualityTitleKeys,
} from '../src/ops-quality.mjs'

function check(ok, message, status = 400) {
  if (ok) return
  const error = new Error(message)
  error.status = status
  throw error
}

function baseResources() {
  return [
    {
      id:'r1', title:'Glass Button', source:'21st', author:'Ava', license:'MIT',
      url:'https://example.com/item/1?utm_source=feed', fingerprint:'source-hash-aaaaaaaa',
      tile:true, kind:'component', path:'/components/21st?item=r1',
    },
    {
      id:'r2', title:'Glass Button v2', source:'21st', author:'Ava', license:'',
      url:'https://www.example.com/item/1/', fingerprint:'source-hash-aaaaaaaa',
      tile:false, previewIssue:'blank', kind:'component', path:'/components/21st?item=r2',
      accessibility:{keyboard:false, contrast:false, screenReader:false},
    },
    {
      id:'r3', title:'Button', source:'21st', author:'', license:'', url:'',
      fingerprint:'source-hash-bbbbbbbb', tile:false, previewIssue:'compile',
      kind:'component', path:'/components/21st?item=r3',
    },
    {
      id:'r4', title:'Button', source:'21st', author:'Sam', license:'',
      url:'https://example.org/another', fingerprint:'source-hash-cccccccc',
      tile:true, kind:'component', path:'/components/21st?item=r4',
    },
    {
      id:'r5', title:'折页商店', source:'project', author:'天鹅 UI', license:'',
      path:'/sites?project=r5', tile:true, kind:'site',
    },
    {
      id:'r6', title:'隐藏作品', source:'creator', author:'作者', license:'MIT',
      path:'/community?item=r6', tile:true, kind:'component', work:{owner:'creator-1',origin:'original'},
    },
  ]
}

function harness(options = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE main.accounts (
      id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      salt BLOB NOT NULL, password_hash BLOB NOT NULL, state TEXT NOT NULL
    ) STRICT;
    CREATE TABLE main.sessions (
      digest TEXT PRIMARY KEY, expires INTEGER NOT NULL,
      account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
    ) STRICT;
  `)
  const operations = openOperations({db, file:':memory:', check})
  const add = (id, name, role = 'user', disabled = 0) => {
    db.prepare('INSERT INTO main.accounts VALUES(?,?,?,?,?,?)')
      .run(id, name.toLowerCase(), name, Buffer.alloc(0), Buffer.alloc(0), '{}')
    if (role !== 'user' || disabled) db.prepare('INSERT INTO ops.people(id,role,disabled) VALUES(?,?,?)')
      .run(id, role, disabled)
  }
  add('owner-1', '站长')
  operations.bootstrap('owner-1')
  add('reviewer-1', '审核员')
  add('support-1', '客服')
  add('auditor-1', '审计')
  add('finance-1', '财务')
  add('user-1', '普通用户')
  add('creator-1', '创作者')
  db.exec(`
    CREATE TABLE ops.feedback(resource TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL,
      updated INTEGER NOT NULL,owner TEXT,title TEXT,note TEXT) STRICT;
    CREATE TABLE ops.cases(work TEXT NOT NULL,kind TEXT NOT NULL,closed INTEGER,sent INTEGER,
      subject TEXT,detail TEXT) STRICT;
  `)
  if (options.reportTables !== false) db.exec(`
    CREATE TABLE ops.reports(work TEXT NOT NULL,reporter TEXT NOT NULL,reason TEXT NOT NULL,
      note TEXT NOT NULL,sent INTEGER NOT NULL,closed INTEGER) STRICT;
  `)
  const audit = (actor, action, target, detail = '') => db.prepare(
    'INSERT INTO ops.audit(actorId,actor,action,target,detail,time) VALUES(?,?,?,?,?,?)')
    .run(actor.id, actor.name, action, target, detail, Date.now())
  const tx = fn => {
    if (db.isTransaction) return fn()
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      if (result?.then) throw new Error('transaction cannot span await')
      db.exec('COMMIT')
      return result
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }
  const ctx = {db, ops:operations, check, tx, audit}
  const roles = opsRoles(ctx)
  roles.handle('owner-1', {id:'reviewer-1', roles:['reviewer'], previous:0})
  roles.handle('owner-1', {id:'support-1', roles:['support'], previous:0})
  roles.handle('owner-1', {id:'auditor-1', roles:['auditor'], previous:0})
  roles.handle('owner-1', {id:'finance-1', roles:['finance'], previous:0})
  const resources = options.resources || baseResources()
  const hidden = new Set(options.hidden || ['r6'])
  const hideCalls = []
  const publishing = {
    revision:() => 1,
    catalog:() => resources,
    liveCatalog:() => resources.filter(resource => !hidden.has(resource.id)),
    lookup:() => new Map(resources.map(resource => [resource.id, resource])),
    library:{scanTiles(){}, tileIssue(){ return undefined }, tileTag(){ return undefined }},
  }
  ctx.publishing = publishing
  let time = options.now || 10_000_000_000
  const quality = opsQuality(ctx, {
    roles, resources:() => resources.filter(resource => !hidden.has(resource.id)),
    now:() => time, limits:options.limits, maxDuplicatePairs:options.maxDuplicatePairs,
  })
  return {db, roles, quality, resources, hidden, hideCalls, publishing, clock:{
    get:() => time, set:value => { time = value }, advance:ms => { time += ms },
  }}
}

function allCases(store, actor = 'owner-1', query = 'size=50') {
  return store.quality.handle(actor, null, new URLSearchParams(query))
}
const caseByKind = (data, kind, subtype) => data.items.find(item => item.kind === kind &&
  (!subtype || item.subtype === subtype || item.subtype.startsWith(subtype + ':')))

test('title and URL normalization produces deterministic, bounded duplicate candidates', () => {
  assert.equal(canonicalQualityUrl('https://www.Example.com/a/?utm_source=x&b=2&a=1#frag'),
    'example.com/a?a=1&b=2')
  assert.equal(canonicalQualityUrl('https://example.com/'), '')
  assert.equal(qualityTitleKeys('Glass Button v2').stem, 'glassbutton')
  assert.equal(qualityTitleKeys('Button   Glass').sorted, 'button glass')
  assert.equal(qualityTitleKeys('Button').generic, true)
  const first = generateQualitySignals(baseResources(), {now:100})
  const second = generateQualitySignals([...baseResources()].reverse(), {now:100})
  assert.deepEqual(first.cases, second.cases)
  const duplicate = first.cases.find(item => item.kind === 'duplicate')
  assert.deepEqual(duplicate.targets, ['r1', 'r2'])
  assert.ok(duplicate.evidence.signals.includes('source_fingerprint'))
  assert.ok(duplicate.evidence.signals.includes('url'))
  assert.ok(first.cases.every(item => item.kind !== 'duplicate' || !item.targets.includes('r3')))
  const bounded = generateQualitySignals(baseResources(), {maxDuplicatePairs:0})
  assert.equal(bounded.stats.duplicates.candidates, 0)
  assert.equal(bounded.stats.duplicates.truncated, true)
})

test('accessibility audit is metadata-only and never claims WCAG certification', () => {
  const resource = normalizeQualityResource({
    id:'x', title:'', source:'creator', author:'作者', license:'MIT',
    path:'/community?item=x', tile:true,
    accessibility:{keyboard:false, contrast:'pass', screenReader:'not_tested'},
  })
  const audit = accessibilityAudit(resource)
  assert.equal(audit.wcagCertified, false)
  assert.equal(audit.verdict, 'issue')
  assert.deepEqual(audit.failures.map(item => item.id), ['title', 'keyboard'])
  const untested = accessibilityAudit(normalizeQualityResource({id:'y', title:'Y', source:'project',
    author:'天鹅 UI', license:'MIT', path:'/sites?project=y', tile:true}))
  assert.equal(untested.verdict, 'manual_required')
  assert.equal(untested.wcagCertified, false)
})

test('unscanned governance metrics stay unknown and an empty queue does not fabricate coverage', () => {
  const {quality} = harness()
  const data = quality.handle('auditor-1', null, new URLSearchParams('view=queue'))
  assert.equal(data.scan, null)
  assert.equal(data.coverage.resources, null)
  assert.equal(data.coverage.reports.open, null)
  assert.equal(data.coverage.reports.unmatched, null)
  assert.equal(data.coverage.accessibility.manualReviewed, null)
  assert.equal(data.coverage.accessibility.wcagCertified, null)
  assert.equal(data.coverage.duplicates.candidates, null)
  assert.equal(data.counts.total, 0)
  assert.equal(data.items.length, 0)
  assert.equal(data.assignees.find(person => person.id === 'reviewer-1').roleLabels[0], '审核员')
})

test('scan aggregates duplicates, metadata gaps, preview failures, accessibility and reports', () => {
  const {db, quality} = harness()
  db.exec(`
    INSERT INTO ops.reports VALUES('r1','secret-reporter','copyright','private-complaint',100,NULL);
    INSERT INTO ops.reports VALUES('r1','other-reporter','broken','private-note-2',101,NULL);
    INSERT INTO ops.reports VALUES('r2','reporter-3','broken','private-note-3',102,NULL);
    INSERT INTO ops.reports VALUES('r6','hidden-reporter','unsafe','hidden-secret',103,NULL);
    INSERT INTO ops.feedback(resource,kind,status,updated,owner,title,note)
      VALUES('r1','preview','open',104,'private-owner','private-title','private-body');
  `)
  const result = quality.handle('reviewer-1', {action:'scan'})
  assert.equal(result.ok, true)
  assert.equal(result.run.resources, 5)
  const data = allCases({quality})
  assert.ok(data.scan)
  assert.equal(data.scan.actor, '审核员')
  assert.equal(data.coverage.resources, 5)
  const duplicate = caseByKind(data, 'duplicate')
  assert.match(duplicate.title, /重复候选/)
  assert.deepEqual(duplicate.targets.map(item => item.id), ['r1', 'r2'])
  assert.ok(data.items.some(item => item.kind === 'metadata' && item.subtype === 'missing_license'))
  assert.ok(data.items.some(item => item.kind === 'metadata' && item.subtype === 'missing_author'))
  assert.ok(data.items.some(item => item.kind === 'metadata' && item.subtype === 'missing_source'))
  assert.ok(data.items.some(item => item.kind === 'preview' && item.subtype === 'blank'))
  assert.ok(data.items.some(item => item.kind === 'preview' && item.subtype === 'compile'))
  const accessibility = data.items.find(item => item.kind === 'accessibility' && item.targets[0]?.id === 'r2')
  assert.equal(accessibility.severity, 'high')
  assert.equal(accessibility.evidence.wcagCertified, false)
  assert.ok(data.items.some(item => item.kind === 'accessibility' && item.subtype === 'manual_review' &&
    item.targets[0]?.id === 'r5'))
  const report = data.items.find(item => item.kind === 'report' && item.targets[0]?.id === 'r1')
  assert.equal(report.evidence.total, 3)
  assert.deepEqual(report.evidence.breakdown.map(item => [item.source, item.reason, item.count]), [
    ['feedback', 'preview', 1], ['report', 'broken', 1], ['report', 'copyright', 1],
  ])
  assert.equal(data.coverage.reports.open, 5)
  assert.equal(data.coverage.reports.matched, 4)
  assert.equal(data.coverage.reports.unmatched, 1)
  assert.equal(data.coverage.accessibility.manualReviewed, null)
  assert.equal(data.coverage.accessibility.wcagCertified, null)
  const encoded = JSON.stringify(data)
  for (const secret of ['secret-reporter','private-complaint','reporter-3','private-note-3','private-owner',
    'private-body','hidden-reporter','hidden-secret','隐藏作品','r6']) {
    assert.equal(encoded.includes(secret), false, `response leaked ${secret}`)
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM ops.quality_cases').get().n, data.counts.total)
})

test('report aggregation reports unknown, rather than zero, when moderation tables are unavailable', () => {
  const {quality} = harness({reportTables:false})
  quality.handle('owner-1', {action:'scan'})
  const data = allCases({quality})
  assert.equal(data.coverage.reports.complete, false)
  assert.equal(data.coverage.reports.open, null)
  assert.equal(data.coverage.reports.matched, null)
  assert.equal(data.coverage.reports.unmatched, null)
  assert.equal(data.coverage.metadataGaps.license, 4)
})

test('missing signals are candidates only and never mutate hidden publication state', () => {
  const {db, quality, hidden, hideCalls} = harness()
  const before = [...hidden].sort()
  quality.handle('reviewer-1', {action:'scan'})
  assert.deepEqual([...hidden].sort(), before)
  assert.deepEqual(hideCalls, [])
  const data = allCases({quality})
  const duplicate = caseByKind(data, 'duplicate')
  assert.equal(duplicate.active, true)
  assert.match(duplicate.summary, /不会自动合并、隐藏或下架/)
  quality.handle('reviewer-1', {action:'note', id:duplicate.id, version:duplicate.version, message:'已人工核对'})
  assert.deepEqual([...hidden].sort(), before)
  assert.equal(db.prepare('SELECT active FROM ops.quality_cases WHERE id=?').get(duplicate.id).active, 1)
})

test('hiding a target suppresses its title and identifiers on read without rescanning', () => {
  const {quality, hidden} = harness()
  quality.handle('reviewer-1', {action:'scan'})
  hidden.add('r2')
  const data = allCases({quality})
  const encoded = JSON.stringify(data)
  assert.equal(encoded.includes('r2'), false)
  assert.equal(encoded.includes('Glass Button v2'), false)
  const duplicate = caseByKind(data, 'duplicate')
  assert.match(duplicate.title, /1 项目标已不可见/)
  assert.deepEqual(duplicate.targets.map(item => item.id), ['r1'])
  assert.ok(data.counts.unavailable >= 2)
  hidden.add('r1')
  const after = allCases({quality})
  assert.equal(caseByKind(after, 'duplicate'), undefined)
  assert.equal(JSON.stringify(after).includes('Glass Button'), false)
})

test('triage supports assign, support note, defer, resolve, reopen and optimistic versions', () => {
  const {db, quality, clock} = harness()
  quality.handle('reviewer-1', {action:'scan'})
  let item = allCases({quality}).items.find(entry => entry.kind === 'preview')
  assert.throws(() => quality.handle('support-1', {action:'assign', id:item.id, version:item.version,
    assignee:'support-1'}), error => error.status === 403)
  assert.throws(() => quality.handle('reviewer-1', {action:'assign', id:item.id, version:item.version,
    assignee:'auditor-1'}), error => error.status === 400)
  const assigned = quality.handle('reviewer-1', {action:'assign', id:item.id,
    version:item.version, assignee:'reviewer-1'})
  assert.equal(assigned.item.status, 'assigned')
  item.version = assigned.item.version
  const mine = quality.handle('reviewer-1', null,
    new URLSearchParams('view=queue&assignee=me&size=50'))
  assert.ok(mine.items.some(entry => entry.id === item.id))
  const noted = quality.handle('support-1', {action:'note', id:item.id, version:item.version,
    message:'已向创作者确认：复现条件与来源，等待回执。'})
  assert.equal(noted.item.status, 'assigned')
  item.version = noted.item.version
  const deferred = quality.handle('reviewer-1', {action:'defer', id:item.id, version:item.version,
    until:clock.get() + 3 * 86_400_000})
  assert.equal(deferred.item.status, 'deferred')
  item.version = deferred.item.version
  assert.throws(() => quality.handle('reviewer-1', {action:'defer', id:item.id,
    version:item.version, until:clock.get() + 91 * 86_400_000}), error => error.status === 400)
  const resolved = quality.handle('reviewer-1', {action:'resolve', id:item.id, version:item.version,
    resolution:'已修复并重新生成预览'})
  assert.equal(resolved.item.status, 'resolved')
  item.version = resolved.item.version
  assert.throws(() => quality.handle('reviewer-1', {action:'resolve', id:item.id,
    version:item.version}), error => error.status === 409)
  const reopened = quality.handle('reviewer-1', {action:'reopen', id:item.id, version:item.version})
  assert.equal(reopened.item.status, 'assigned')
  const detail = allCases({quality}, 'owner-1', 'size=50&id=' + item.id).selected
  assert.ok(detail.notes.some(note => note.kind === 'note' &&
    note.message === '已向创作者确认：复现条件与来源，等待回执。'))
  assert.ok(detail.notes.some(note => note.kind === 'event' && note.message.includes('重新打开')))
  assert.equal(detail.noteCount, 1)
  assert.ok(db.prepare("SELECT count(*) AS n FROM ops.audit WHERE target=?").get(item.id).n >= 5)
  assert.throws(() => quality.handle('auditor-1', {action:'resolve', id:item.id,
    version:reopened.item.version}), error => error.status === 403)
})

test('batch actions are bounded, optimistic and fully rolled back on conflict or audit failure', () => {
  const {db, quality} = harness()
  quality.handle('reviewer-1', {action:'scan'})
  const initial = allCases({quality}).items.filter(item => item.kind === 'preview').slice(0, 2)
  assert.equal(initial.length, 2)
  const assigned = quality.handle('reviewer-1', {action:'batch', op:'assign',
    items:initial.map(item => ({id:item.id, version:item.version})), assignee:'reviewer-1'})
  assert.equal(assigned.updated, 2)
  const first = allCases({quality}).items.find(item => item.id === initial[0].id)
  const second = allCases({quality}).items.find(item => item.id === initial[1].id)
  assert.equal(first.status, 'assigned')
  assert.equal(second.status, 'assigned')
  const before = db.prepare('SELECT status,version FROM ops.quality_cases WHERE id=?').get(first.id)
  assert.throws(() => quality.handle('reviewer-1', {action:'batch', op:'resolve', items:[
    {id:first.id, version:first.version}, {id:second.id, version:second.version - 1},
  ], resolution:'批量核对完成'}), error => error.status === 409)
  assert.deepEqual(db.prepare('SELECT status,version FROM ops.quality_cases WHERE id=?').get(first.id), before)

  db.exec(`CREATE TRIGGER ops.deny_quality_audit BEFORE INSERT ON ops.audit
    WHEN NEW.action='解决质量事项' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END`)
  const notesBefore = db.prepare('SELECT count(*) AS n FROM ops.quality_notes').get().n
  assert.throws(() => quality.handle('reviewer-1', {action:'batch', op:'resolve', items:[
    {id:first.id, version:first.version}, {id:second.id, version:second.version},
  ], resolution:'批量核对完成'}), /audit unavailable/)
  assert.deepEqual(db.prepare('SELECT status,version FROM ops.quality_cases WHERE id=?').get(first.id), before)
  assert.deepEqual({...db.prepare('SELECT status,version FROM ops.quality_cases WHERE id=?').get(second.id)},
    {status:'assigned', version:second.version})
  assert.equal(db.prepare('SELECT count(*) AS n FROM ops.quality_notes').get().n, notesBefore)
  db.exec('DROP TRIGGER ops.deny_quality_audit')
  assert.throws(() => quality.handle('reviewer-1', {action:'batch', op:'resolve',
    items:Array.from({length:41}, (_, index) => ({id:first.id, version:first.version})),
    resolution:'超限'}), error => error.status === 400)
  assert.throws(() => quality.handle('reviewer-1', {action:'batch', op:'note', items:[
    {id:first.id, version:first.version}, {id:first.id, version:first.version},
  ], message:'重复项'}), error => error.status === 400)
})

test('rescan is idempotent, preserves workflow state and flags changed evidence for re-review', () => {
  const {db, quality, resources} = harness()
  db.prepare("INSERT INTO ops.reports VALUES('r1','reporter','broken','evidence',100,NULL)").run()
  const first = quality.handle('reviewer-1', {action:'scan'})
  assert.ok(first.run.added > 0)
  const second = quality.handle('reviewer-1', {action:'scan'})
  assert.equal(second.run.added, 0)
  assert.equal(second.run.updated, 0)
  assert.equal(second.run.deactivated, 0)
  const report = allCases({quality}).items.find(item =>
    item.kind === 'report' && item.targets[0]?.id === 'r1') ||
    allCases({quality}).items.find(item => item.kind === 'report')
  assert.ok(report)
  const resolved = quality.handle('reviewer-1', {action:'resolve', id:report.id,
    version:report.version, resolution:'已人工核对举报'})
  assert.equal(resolved.item.status, 'resolved')
  db.prepare("INSERT INTO ops.reports VALUES('r1','another','broken','new evidence',200,NULL)").run()
  const changed = quality.handle('reviewer-1', {action:'scan'})
  assert.ok(changed.run.updated >= 1)
  const updated = allCases({quality}).items.find(item => item.id === report.id)
  assert.equal(updated.status, 'resolved')
  assert.equal(updated.reviewAgain, true)
  assert.notEqual(updated.version, resolved.item.version)
  const compile = resources.find(resource => resource.id === 'r3')
  compile.previewIssue = ''
  quality.handle('reviewer-1', {action:'scan'})
  const inactive = allCases({quality}).items.find(item => item.kind === 'preview' && item.targets[0]?.id === 'r3')
  assert.equal(inactive.active, false)
  compile.previewIssue = 'compile'
  quality.handle('reviewer-1', {action:'scan'})
  const active = allCases({quality}).items.find(item => item.id === inactive.id)
  assert.equal(active.active, true)
  assert.ok(active.version > inactive.version)
})

test('quality input validation, cross-site guard and rate limiting protect mutations', () => {
  const {quality} = harness()
  quality.handle('reviewer-1', {action:'scan'})
  const item = allCases({quality}).items.find(entry => entry.kind === 'metadata')
  const invalid = [
    [], 'scan',
    {action:'unknown'},
    {action:'scan', extra:true},
    {action:'note', id:'bad-id', version:1, message:'x'},
    {action:'note', id:item.id, version:item.version, message:'x'.repeat(601)},
    {action:'note', id:item.id, version:item.version, message:'ok', extra:1},
    {action:'assign', id:item.id, version:item.version, assignee:'user-1'},
    {action:'defer', id:item.id, version:item.version, until:0},
    {action:'batch', op:'resolve', items:[], resolution:'none'},
  ]
  for (const body of invalid) assert.throws(() => quality.handle('reviewer-1', body),
    error => [400, 409].includes(error.status))
  const base = {action:'note', id:item.id, version:item.version, message:'来源与证据已核对'}
  assert.throws(() => quality.handle('reviewer-1', base, undefined, {
    method:'PATCH', origin:'https://evil.example', fetchSite:'same-origin',
    headers:{'x-swan-account':'reviewer-1'},
  }), error => error.status === 403)
  assert.throws(() => quality.handle('reviewer-1', base, undefined, {
    method:'PATCH', expectedOrigin:'http://127.0.0.1:4196',
    origin:'http://127.0.0.1:4196', fetchSite:'same-origin',
    headers:{'x-swan-account':'support-1'},
  }), error => error.status === 409)
  const ok = quality.handle('reviewer-1', base, undefined, {
    method:'PATCH', expectedOrigin:'http://127.0.0.1:4196',
    origin:'http://127.0.0.1:4196', fetchSite:'same-origin',
    headers:{'x-swan-account':'reviewer-1'},
  })
  assert.equal(ok.ok, true)

  const limited = harness({limits:{change:{count:2, ms:60_000}}})
  limited.quality.handle('reviewer-1', {action:'scan'})
  const target = allCases(limited).items[0]
  let version = target.version
  for (let index = 0; index < 2; index++) {
    const result = limited.quality.handle('support-1', {action:'note', id:target.id, version,
      message:'限流测试 ' + index})
    version = result.item.version
  }
  assert.throws(() => limited.quality.handle('support-1', {action:'note', id:target.id, version,
    message:'第三次'}), error => error.status === 429)
})

test('read access is permission-scoped and support can note without resolving', () => {
  const {quality} = harness()
  quality.handle('reviewer-1', {action:'scan'})
  for (const actor of ['owner-1', 'reviewer-1', 'support-1', 'auditor-1']) {
    assert.ok(allCases({quality}, actor).items.length > 0)
  }
  assert.throws(() => allCases({quality}, 'finance-1'), error => error.status === 403)
  assert.throws(() => allCases({quality}, 'user-1'), error => error.status === 403)
  const item = allCases({quality}).items.find(entry => entry.status === 'open')
  assert.throws(() => quality.handle('support-1', {action:'resolve', id:item.id,
    version:item.version, resolution:'越权解决'}), error => error.status === 403)
  const note = quality.handle('support-1', {action:'note', id:item.id, version:item.version,
    message:'客服补充可复现步骤'})
  assert.equal(note.ok, true)
  assert.equal(allCases({quality}).items.find(entry => entry.id === item.id).status, 'open')
})
