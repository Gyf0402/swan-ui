import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  LogSafetyError, PUBLIC_LOG_FIELDS, REQUIRED_LOG_FIELDS, assertPublicLog, sanitizeLogEvent,
} from './log-safety.mjs'

const fixtures = JSON.parse(readFileSync(new URL('./fixtures.json', import.meta.url), 'utf8'))
const sentinels = fixtures.sentinels
const sentinelValues = Object.values(sentinels)
const markers = sentinelValues

function containsSentinel(text) {
  const lower = text.toLowerCase()
  return sentinelValues.some(value => lower.includes(value.toLowerCase()))
}

function assertSafeError(caseId, candidate, expected, expectedCase = caseId) {
  let caught
  assert.throws(() => assertPublicLog(candidate, { caseId, sentinels }), error => {
    caught = error
    return error instanceof LogSafetyError
  })
  assert.equal(caught.caseId, expectedCase)
  assert.equal(caught.field, expected.field)
  assert.equal(caught.category, expected.category)
  assert.equal(caught.message, `case "${expectedCase}": field "${expected.field}" failed [${expected.category}]`)
  assert.equal(containsSentinel(caught.message), false, 'error message must not echo sentinels')
  assert.equal(caught.message.includes('placeholder'), false, 'error message must not echo field values')
  return caught
}

test('共享 fixture 与 Node 允许字段、四个场景和占位标识一致', () => {
  assert.equal(fixtures.version, 1)
  assert.deepEqual(fixtures.allowedFields, [...PUBLIC_LOG_FIELDS])
  assert.deepEqual(fixtures.requiredFields, [...REQUIRED_LOG_FIELDS])
  assert.deepEqual(Object.keys(sentinels), ['credential', 'email', 'query', 'draft', 'orderNote'])
  assert.equal(new Set(sentinelValues).size, 5)
  assert.deepEqual(fixtures.cases.map(row => row.id), [
    'normal-request', 'permission-denied', 'compile-failed', 'order-processed',
  ])
  for (const row of fixtures.cases) {
    assert.ok(row.label)
    const raw = JSON.stringify(row.event)
    for (const marker of markers) assert.ok(raw.includes(marker), `${row.id} fixture includes ${marker}`)
    for (const key of Object.keys(row.expected)) assert.ok(PUBLIC_LOG_FIELDS.includes(key))
    assert.deepEqual(Object.keys(row.expected).filter(key => REQUIRED_LOG_FIELDS.includes(key)),
      [...REQUIRED_LOG_FIELDS])
  }
})

test('正常请求、权限拒绝、编译失败、订单处理只保留允许字段且不泄漏占位值', () => {
  for (const row of fixtures.cases) {
    const before = structuredClone(row.event)
    const output = sanitizeLogEvent(row.event, { caseId: row.id, sentinels })
    assert.deepEqual(output, row.expected, row.id)
    assert.deepEqual(row.event, before, 'sanitize does not mutate the input')
    assert.equal(containsSentinel(JSON.stringify(output)), false, row.id)
    assert.deepEqual(Object.keys(output).filter(key => !PUBLIC_LOG_FIELDS.includes(key)), [])
    assert.equal(assertPublicLog(output, { caseId: row.id, sentinels }), output)
  }
})

test('拟公开输出顶层、嵌套对象和异常信息出现占位标识时均失败且不泄露值', () => {
  for (const row of fixtures.cases) {
    for (const [name, marker] of Object.entries(sentinels)) {
      assertSafeError(row.id, { ...row.expected, [name]: `raw ${marker}` },
        { field: name, category: 'unknown-field' })
      assertSafeError(row.id, { ...row.expected, context: { nested: { [name]: marker } } },
        { field: 'context', category: 'unknown-field' })
      assertSafeError(row.id, { ...row.expected, error: { message: `failed: ${marker}` } },
        { field: 'error', category: 'unknown-field' })
      assertSafeError(row.id, { ...row.expected, action: { nested: marker } },
        { field: 'action', category: 'invalid-type' })
      for (const field of ['action', 'route', 'correlationId', 'errorCode']) {
        assertSafeError(row.id, { ...row.expected, errorCode: 'safe_code', [field]: `x${marker}` },
          { field, category: 'sensitive-value' })
      }
    }
    assertSafeError(row.id, { ...row.expected, error: new Error(`failed ${sentinels.draft}`) },
      { field: 'error', category: 'unknown-field' })
  }
})

test('共享拒绝样例覆盖未知字段、嵌套对象、异常消息和允许字段中的敏感值', () => {
  assert.ok(fixtures.rejections.length >= 6)
  for (const row of fixtures.rejections) {
    assertSafeError(`rejection-${row.id}`, row.output, { field: row.field, category: row.category })
  }
})

test('原始 Error、嵌套请求上下文和额外字段默认被清理；允许字段泄漏时输出缺字段', () => {
  const base = fixtures.cases.find(row => row.id === 'compile-failed').event
  const raw = {
    ...base,
    error: new Error(`compile failed near ${sentinels.draft} for ${sentinels.email}`),
    headers: { cookie: `session=${sentinels.credential}` },
    user: { email: sentinels.email },
    query: sentinels.query,
  }
  const output = sanitizeLogEvent(raw, { caseId: 'error-object', sentinels })
  assert.deepEqual(output, fixtures.cases.find(row => row.id === 'compile-failed').expected)
  assert.equal(containsSentinel(JSON.stringify(output)), false)

  const polluted = sanitizeLogEvent({
    ...fixtures.cases[0].expected,
    route: `/api/gallery?q=${sentinels.query}`,
    correlationId: sentinels.credential,
    errorCode: sentinels.orderNote,
    action: sentinels.email,
  }, { caseId: 'polluted-fields', sentinels })
  assert.deepEqual(polluted, { status: 200, durationMs: 38 })
  assert.equal(containsSentinel(JSON.stringify(polluted)), false)
  assert.throws(
    () => assertPublicLog(polluted, { caseId: 'polluted-fields', sentinels }),
    error => error instanceof LogSafetyError && error.category === 'missing-field' && error.field === 'action',
  )
})

test('字段类型、格式、缺口和异常结构使用稳定检查类别且不回显字段值', () => {
  const expected = fixtures.cases[0].expected
  for (const field of REQUIRED_LOG_FIELDS) {
    const candidate = { ...expected }
    delete candidate[field]
    assertSafeError('missing', candidate, { field, category: 'missing-field' })
  }
  const invalid = [
    ['action', 'Gallery List', 'invalid-format'],
    ['route', '/api/gallery?private=raw-value', 'invalid-format'],
    ['route', '/api/private raw value', 'invalid-format'],
    ['status', '200', 'invalid-type'],
    ['status', 99, 'invalid-format'],
    ['status', 600, 'invalid-format'],
    ['durationMs', '38', 'invalid-type'],
    ['durationMs', -1, 'invalid-format'],
    ['durationMs', 3_600_001, 'invalid-format'],
    ['durationMs', 1.5, 'invalid-format'],
    ['correlationId', 'short', 'invalid-format'],
    ['correlationId', 'UPPERCASE-ID', 'invalid-format'],
    ['errorCode', 'Not A Code', 'invalid-format'],
    ['action', { nested: 'private raw value' }, 'invalid-type'],
    ['errorCode', undefined, 'invalid-type'],
  ]
  for (const [field, value, category] of invalid) {
    const candidate = { ...expected, errorCode: 'compile_failed', [field]: value }
    const caught = assertSafeError('invalid', candidate, { field, category })
    assert.equal(caught.message.includes('raw value'), false, 'error message must not echo the field value')
    assert.equal(caught.message.includes('Gallery List'), false)
  }
  assertSafeError('non-object', null, { field: '<event>', category: 'invalid-event' })
  assertSafeError('non-object', [], { field: '<event>', category: 'invalid-event' })
  assertSafeError('non-object', 'SYNTHETIC_DRAFT_9c2b7e', { field: '<event>', category: 'invalid-event' })
  assert.equal(assertPublicLog(expected, { sentinels }), expected)
})

test('非法用例名或动态键名不会把占位值带进失败提示', () => {
  const expected = fixtures.cases[0].expected
  const caughtKey = assertSafeError(`case-${sentinels.credential}`, {
    ...expected, [sentinels.email]: 'placeholder',
  }, { field: '<unknown>', category: 'unknown-field' }, '<case>')
  assert.equal(caughtKey.message.includes(sentinels.credential), false)
  assert.equal(caughtKey.message.includes(sentinels.email), false)
  assert.equal(caughtKey.caseId, '<case>')
  assert.deepEqual(sanitizeLogEvent({ ...expected, [sentinels.draft]: 'placeholder' }, { sentinels }), expected)
  const badCategory = new LogSafetyError('case-ok', 'route', sentinels.credential, sentinels)
  assert.equal(badCategory.category, 'invalid-error')
  assert.equal(containsSentinel(badCategory.message), false)
})
