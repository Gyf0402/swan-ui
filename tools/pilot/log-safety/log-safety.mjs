// Offline log-safety fixtures and assertions for the backend migration pilot.
// Only allowlisted scalar fields may appear in a public debug record. Raw
// requests, nested context, credentials and exception messages never pass.
export const PUBLIC_LOG_FIELDS = Object.freeze([
  'action', 'route', 'status', 'durationMs', 'correlationId', 'errorCode',
])
export const REQUIRED_LOG_FIELDS = Object.freeze([
  'action', 'route', 'status', 'durationMs', 'correlationId',
])

const ALLOWED = new Set(PUBLIC_LOG_FIELDS)
const REQUIRED = new Set(REQUIRED_LOG_FIELDS)
const CASE_ID = /^[A-Za-z0-9_-]{1,64}$/
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,31}$/
const ACTION = /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9_-]*)+$/
const CORRELATION_ID = /^[a-z0-9][a-z0-9-]{7,63}$/
const ERROR_CODE = /^[a-z][a-z0-9_]{1,47}$/
const MAX_DURATION_MS = 3_600_000
const CATEGORIES = new Set([
  'invalid-event', 'unknown-field', 'missing-field', 'invalid-type', 'invalid-format', 'sensitive-value',
])

function validRoute(value) {
  if (typeof value !== 'string' || value.length > 180 || !value.startsWith('/') || /[?#\s@]/.test(value)) return false
  const segments = value.slice(1).split('/')
  if (value.endsWith('/')) segments.pop()
  return segments.length > 0 && segments.every(segment =>
    /^(?:[A-Za-z0-9_-]+|:[A-Za-z][A-Za-z0-9_]*)$/.test(segment))
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function normalizeSentinels(sentinels) {
  const values = Array.isArray(sentinels)
    ? sentinels
    : sentinels && typeof sentinels === 'object'
      ? Object.values(sentinels)
      : []
  return [...new Set(values.filter(value => typeof value === 'string' && value.length > 0)
    .map(value => value.toLowerCase()))]
}

function hasSentinel(value, sentinels) {
  if (typeof value !== 'string' || !sentinels.length) return false
  const text = value.toLowerCase()
  return sentinels.some(sentinel => text.includes(sentinel))
}

function safeCaseId(caseId, sentinels) {
  return typeof caseId === 'string' && CASE_ID.test(caseId) && !hasSentinel(caseId, sentinels)
    ? caseId : '<case>'
}

function safeFieldName(field, sentinels) {
  if (field === '<event>' || field === '<unknown>') return field
  return typeof field === 'string' && FIELD_NAME.test(field) && !hasSentinel(field, sentinels)
    ? field : '<unknown>'
}

export class LogSafetyError extends Error {
  constructor(caseId, field, category, sentinels = []) {
    const markers = normalizeSentinels(sentinels)
    const safeCase = safeCaseId(caseId, markers)
    const safeField = safeFieldName(field, markers)
    const safeCategory = typeof category === 'string' && CATEGORIES.has(category) ? category : 'invalid-error'
    super(`case "${safeCase}": field "${safeField}" failed [${safeCategory}]`)
    this.name = 'LogSafetyError'
    this.caseId = safeCase
    this.field = safeField
    this.category = safeCategory
  }
}

function fieldIssue(field, value, sentinels) {
  if (hasSentinel(value, sentinels)) return 'sensitive-value'
  if (field === 'status' || field === 'durationMs') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 'invalid-type'
    if (!Number.isInteger(value)) return 'invalid-format'
    if (field === 'status' && (value < 100 || value > 599)) return 'invalid-format'
    if (field === 'durationMs' && (value < 0 || value > MAX_DURATION_MS)) return 'invalid-format'
    return null
  }
  if (typeof value !== 'string') return 'invalid-type'
  if (field === 'action' && !ACTION.test(value)) return 'invalid-format'
  if (field === 'route' && !validRoute(value)) return 'invalid-format'
  if (field === 'correlationId' && !CORRELATION_ID.test(value)) return 'invalid-format'
  if (field === 'errorCode' && !ERROR_CODE.test(value)) return 'invalid-format'
  return null
}

export function sanitizeLogEvent(input, { caseId = 'sanitize', sentinels = [] } = {}) {
  const markers = normalizeSentinels(sentinels)
  if (!isPlainObject(input)) throw new LogSafetyError(caseId, '<event>', 'invalid-event', markers)
  const output = {}
  for (const field of PUBLIC_LOG_FIELDS) {
    if (!Object.hasOwn(input, field)) continue
    const value = input[field]
    if (fieldIssue(field, value, markers) === null) output[field] = value
  }
  return output
}

// Validates a proposed public output (or a record emitted by another service).
// Unknown fields, nested objects, exception objects and allowlisted fields that
// contain a synthetic sentinel are rejected without echoing any field value.
export function assertPublicLog(candidate, { caseId = 'case', sentinels = [] } = {}) {
  const markers = normalizeSentinels(sentinels)
  if (!isPlainObject(candidate)) throw new LogSafetyError(caseId, '<event>', 'invalid-event', markers)
  for (const key of Object.keys(candidate)) {
    if (!ALLOWED.has(key)) throw new LogSafetyError(caseId, key, 'unknown-field', markers)
  }
  for (const field of REQUIRED_LOG_FIELDS) {
    if (!Object.hasOwn(candidate, field)) throw new LogSafetyError(caseId, field, 'missing-field', markers)
  }
  for (const field of PUBLIC_LOG_FIELDS) {
    if (!Object.hasOwn(candidate, field)) continue
    const issue = fieldIssue(field, candidate[field], markers)
    if (issue) throw new LogSafetyError(caseId, field, issue, markers)
  }
  return candidate
}
