import test from 'node:test'
import assert from 'node:assert/strict'
import { stale } from '../scripts/freshness.mjs'

test('freshness depends on actual runs even when data has not changed', () => {
  const good = { status: 'completed', conclusion: 'success', updated_at: new Date().toISOString() }
  const bad = { ...good, conclusion: 'failure' }
  assert.equal(stale([bad, good]), false)
  assert.equal(stale([bad, bad, good]), true)
  assert.equal(stale([good, bad, bad]), false)
  assert.equal(stale([good], Date.now() + 166 * 60_000), true)
  assert.equal(stale([]), true)
})
