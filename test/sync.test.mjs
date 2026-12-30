import test from 'node:test'
import assert from 'node:assert/strict'
import { clean, collect, render, source, validate } from '../sync.mjs'

const now = Date.now()
const row = { ip: '1.1.1.1', port: 8080, protocol: 'http', country: 'AU', city: 'Sydney', anonymity: 'unknown',
  latencyMs: 42, seeded: false, source: 'monosans/proxy-list', license: 'MIT' }
const meta = { rowCount: 1, lastStatus: 'synced', isSeeded: false, lastSyncAt: now,
  lastSyncIso: new Date(now).toISOString(), source: row.source, license: 'MIT' }
const fixture = { total: 1, proxies: [row], meta }

test('publish only the specified public fields and keep the latest geography out of raw files', () => {
  const snapshot = validate({ ...fixture, proxies: [{ ...row, privateKey: 'must-not-copy', url: 'private' }] })
  const { current, raw, meta: result } = render(snapshot)
  assert.equal(result.count, 1)
  assert.equal(result.source, source)
  assert.equal(JSON.parse(current['proxies.json'])[0].country, 'AU')
  assert.equal(current['proxies.txt'], 'http://1.1.1.1:8080\n')
  assert.match(current['proxies.csv'], /,AU,Sydney,unknown,42/)
  assert.doesNotMatch(JSON.stringify(current), /must-not-copy|private/)
  assert.doesNotMatch(JSON.stringify(raw), /country|,AU,|city|Sydney|must-not-copy/)
})

test('reject seeds, unexpected sources, partial, future, stale and unsuccessful responses', () => {
  for (const patch of [{ isSeeded: true }, { lastStatus: 'offline_fallback' },
    { lastSyncIso: 'bad' }, { rowCount: 2 }, { source: 'other' }]) {
    assert.throws(() => validate({ ...fixture, meta: { ...meta, ...patch } }))
  }
  assert.throws(() => validate(fixture, now + 126 * 60_000))
  assert.throws(() => validate(fixture, now - 301_000))
  assert.throws(() => validate({ ...fixture, proxies: [] }))
  assert.throws(() => validate({ ...fixture, proxies: [{ ...row, seeded: true }] }))
})

test('deduplicate normalized addresses and reject malformed fields and private ranges', () => {
  const rows = [row, row, { ...row, protocol: 'socks5' },
    { ...row, ip: '2606:4700:4700::1111' }, { ...row, ip: '2606:4700:4700:0:0:0:0:1111' },
    ...['127.0.0.1', '::1', '2001:db8::1', '::ffff:10.0.0.1', '169.254.169.254',
      '10.0.0.2', '127.1', 'user:pass@host', 'not-an-ip'].map(ip => ({ ...row, ip })),
    ...[{ port: 0 }, { port: 65536 }, { port: '80' }, { protocol: 'file' },
      { country: '=1+2' }, { latencyMs: '1,2' }].map(patch => ({ ...row, ...patch }))]
  const entries = clean(rows)
  assert.equal(entries.size, 3)
  assert.ok(entries.has('http://[2606:4700:4700::1111]:8080'))
})

test('advancing the source clock alone never churns Git history', () => {
  const snapshot = validate(fixture)
  const previous = render(snapshot)
  const later = { ...snapshot, sourceUpdatedAt: new Date(now + 60_000).toISOString() }
  const next = render(later, previous.meta)
  assert.equal(next.changed, false)
  assert.deepEqual(next.raw, previous.raw)
  assert.equal(render({ ...later, entries: clean([{ ...row, latencyMs: 55 }]) }, previous.meta).changed, true)
  assert.throws(() => render({ ...snapshot, sourceUpdatedAt: new Date(now - 1000).toISOString() }, previous.meta))
})

test('a failed attempt is retried and bad data never replaces the last good export', async () => {
  let calls = 0
  const pause = async () => {}
  const fetcher = async url => {
    assert.equal(url, source)
    calls++
    if (calls === 1) return new Response('bad', { status: 503 })
    if (calls === 2) return Response.json({ total: 0 })
    return Response.json(fixture)
  }
  const snapshot = await collect({ fetcher, pause })
  assert.equal(calls, 3)
  assert.equal(snapshot.entries.size, 1)
  await assert.rejects(collect({ pause, fetcher: async () => Response.json({}) }), /three attempts/)
})

test('optional alternate input stays separate and discards unneeded fields', () => {
  const rows = clean([{ ip: row.ip, port: 8080, protocols: ['http', 'socks5'], country_code: 'US',
    latency_ms: 90, asn_org: 'ignore' }], true)
  assert.equal(rows.size, 2)
  assert.equal([...rows.values()][0].country, 'US')
  assert.doesNotMatch(JSON.stringify([...rows.values()]), /ignore/)
})

test('credentials cannot enter downloads and city cannot inject CSV cells', () => {
  assert.throws(() => clean([{ ...row, password: 'reject' }]))
  const result = clean([{ ...row, city: 'Place,=unsafe' }])
  assert.equal([...result.values()][0].city, null)
})
