import assert from 'node:assert/strict'
import { test } from 'node:test'
import { manifest, validate } from './manifest.mjs'

const { data } = manifest()
for (const [name, breakData, message] of [
  ['duplicate ID', d => d.entries.push(d.entries[0]), /duplicate ID/],
  ['missing related ID', d => d.entries[0].related.push('missing'), /missing reference/],
  ['missing scene', d => d.entries.find(e => e.kind === 'community').related.push('scene-missing'), /missing reference/],
  ['missing category', d => { d.entries[0].category = 'missing' }, /unknown category/],
  ['missing featured ID', d => d.curated.push('missing'), /missing ordering reference/],
  ['missing translation', d => { delete d.entries[0].title.ko }, /missing .*\.ko/],
]) {
  test('build rejects ' + name, () => {
    const invalid = structuredClone(data)
    breakData(invalid)
    assert.throws(() => validate(invalid), message)
  })
}
