import assert from 'node:assert/strict'
import { replayPilot } from '../../../prototype/src/entitlement-pilot.mjs'
import { accessSamples, auditSteps, mockEvents } from './samples.mjs'

const channels = ['detail', 'preview', 'download', 'remix', 'ai']

export function checkSample({ name, actor, sku, edition, expected, events }) {
  const { read } = replayPilot(events)
  const row = { name, actor, sku, edition }
  for (const [index, channel] of channels.entries()) {
    const response = read(actor, sku, edition, channel)
    const message = name + ' / ' + channel
    const result = expected[index]
    if (result === 'source') {
      const source = 'export const fixture = "' + sku + '@' + edition + '"'
      const delivered = {
        detail: response.code, preview: response.script, download: response.file?.content,
        remix: response.code, ai: response.files?.[0]
      }
      assert.equal(response.status, 200, message)
      assert.equal(delivered[channel], source, message)
      if (channel === 'remix') {
        assert.equal(response.credit, 'demo61:creator', message)
        assert.equal(response.license, 'MIT', message)
        assert.equal(response.originalEdition, edition, message)
      }
    } else {
      // Compare the entire object. Nested previews, links, files or source text
      // must not be returned on a locked detail page or any denied channel.
      const allowed = result === 'summary' ? { status: 200, sku, edition, unlocked: false } : { status: 404 }
      assert.deepEqual(response, allowed, message)
    }
    row[channel] = result
  }
  return row
}

export function pilotReport() {
  const events = mockEvents(auditSteps)
  const { mode, rows, orders, ledger, balance } = replayPilot(events)
  const replayed = replayPilot([...events.toReversed(), ...events])
  assert.deepEqual(replayed.orders, orders)
  assert.deepEqual(replayed.ledger, ledger)
  assert.deepEqual(replayed.rows, rows)
  const matrix = accessSamples.map(checkSample)
  return {
    mode, rules: 'pending-maintainer-review', uniqueEvents: events.length,
    replayDeliveries: events.length * 2, identicalReplay: true, postings: ledger.length,
    orders: rows.map((row, i) => ({ ...row, state: orders[i].state, sku: orders[i].sku, edition: orders[i].edition })),
    creatorBalanceFen: balance, checks: matrix.length * channels.length, matrix
  }
}

if (import.meta.main) console.log(JSON.stringify(pilotReport(), null, 2))
