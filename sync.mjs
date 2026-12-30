import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { BlockList, isIP } from 'node:net'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'

export const source = 'https://peakproxy.io/api/tools/free-proxies?limit=500'
const alternate = 'https://hproxy.com/api/proxy-list?format=json&limit=500'
const maxAge = 125 * 60_000
const maxBytes = 2 * 1024 * 1024
const restricted = new BlockList()
for (const subnet of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24',
  '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24',
  '224.0.0.0/3', '2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20',
]) {
  const [addr, bits] = subnet.split('/')
  restricted.addSubnet(addr, Number(bits), addr.includes(':') ? 'ipv6' : 'ipv4')
}

function address(value) {
  if (typeof value !== 'string' || value.includes('%')) return null
  const family = isIP(value)
  if (family === 4 && !restricted.check(value)) return value
  if (family === 6 && /^[23][a-f0-9]{3}:/i.test(value) && !restricted.check(value, 'ipv6')) {
    return new URL('http://[' + value + ']').hostname.slice(1, -1)
  }
  return null
}

// Whitelist fields and their values. Do not copy upstream objects, error strings or URLs.
export function clean(rows, other = false) {
  const output = new Map()
  for (const row of rows) {
    const ip = address(row?.ip)
    const port = row?.port
    if (!ip || !Number.isInteger(port) || port < 1 || port > 65535) continue
    if (row.username || row.password || row.user || row.pass) continue
    const types = other ? row.protocols : [row.protocol]
    if (!Array.isArray(types) || types.length > 10) continue
    const country = other ? row.country_code : row.country
    const city = typeof row.city === 'string' && /^\p{L}[\p{L}\p{M} .'\u2019()-]{0,79}$/u.test(row.city)
      ? row.city : null
    const latencyMs = other ? row.latency_ms : row.latencyMs
    if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) continue
    if (latencyMs !== null && (!Number.isSafeInteger(latencyMs) || latencyMs < 0 || latencyMs > 120000)) continue
    const anonymity = ['anonymous', 'transparent', 'elite'].includes(row.anonymity) ? row.anonymity : 'unknown'
    for (const protocol of types) {
      if (!['http', 'socks5'].includes(protocol)) continue
      const uri = protocol + '://' + (ip.includes(':') ? '[' + ip + ']' : ip) + ':' + port
      if (!output.has(uri)) output.set(uri, { ip, port, protocol, country, city, anonymity, latencyMs })
    }
  }
  if (!output.size) throw new Error('Empty or invalid data')
  return output
}

export function validate(data, now = Date.now()) {
  const { meta, total, proxies } = data ?? {}
  if (!meta || meta.source !== 'monosans/proxy-list' || meta.license !== 'MIT' ||
    meta.isSeeded !== false || !['synced', 'not_modified', 'synced_text'].includes(meta.lastStatus)) {
    throw new Error('Unconfirmed source')
  }
  const time = Date.parse(meta.lastSyncIso)
  if (!Number.isFinite(time) || time !== meta.lastSyncAt || now - time > maxAge || time - now > 300_000) {
    throw new Error('Invalid or stale synchronization time')
  }
  if (!Array.isArray(proxies) || !total || total !== proxies.length || total !== meta.rowCount ||
    total > 500 || proxies.some(p => p?.seeded !== false || p.source !== meta.source || p.license !== 'MIT')) {
    throw new Error('Incomplete or unrecognized feed')
  }
  const entries = clean(proxies)
  if (entries.size < total * 0.9) throw new Error('Too many rejected records')
  return { entries, sourceUpdatedAt: new Date(time).toISOString() }
}

const digest = text => createHash('sha256').update(text).digest('hex')
const json = value => JSON.stringify(value, null, 2) + '\n'

export function render({ entries, sourceUpdatedAt }, previous = {}, other = false) {
  const rows = [...entries.values()]
  const sha256 = digest(JSON.stringify(rows))
  const changed = previous.sha256 !== sha256
  const updatedAt = !changed && previous.updatedAt ? previous.updatedAt : sourceUpdatedAt
  if (previous.updatedAt && Date.parse(sourceUpdatedAt) < Date.parse(previous.updatedAt)) {
    throw new Error('Source older than published snapshot')
  }
  const meta = { source: other ? alternate : source, updatedAt, count: rows.length, sha256 }
  const txt = [...entries.keys()].join('\n') + '\n'
  const files = values => {
    const fields = Object.keys(values[0])
    return {
      'proxies.json': json(values),
      'proxies.csv': [fields.join(','), ...values.map(row => fields.map(k => row[k]).join(','))].join('\n') + '\n',
      'proxies.txt': txt,
      'metadata.json': json(meta),
    }
  }
  // The rolling release includes current country codes. Keep GeoLite fields out of Git history.
  const archive = rows.map(({ country, city, ...row }) => row)
  return { changed, meta, current: files(rows), raw: files(archive) }
}

async function download(url, fetcher) {
  const response = await fetcher(url, {
    headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000), redirect: 'error',
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json') ||
    Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel()
    throw new Error('Unexpected response')
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > maxBytes) throw new Error('Payload too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export async function collect({ other = false, fetcher = fetch, pause = wait } = {}) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await download(other ? alternate : source, fetcher)
      if (!other) return validate(result)
      if (!Array.isArray(result) || result.length > 500) throw new Error('Unexpected list')
      return { entries: clean(result, true), sourceUpdatedAt: new Date().toISOString() }
    } catch {
      if (attempt === 3) throw new Error('No fresh, valid snapshot after three attempts')
      console.warn('Feed unavailable, stale or invalid. Retrying.')
      await pause(attempt * 5000)
    }
  }
}

async function save(dir, files) {
  await mkdir(dir, { recursive: true })
  for (const [file, text] of Object.entries(files)) {
    const path = join(dir, file)
    const temp = path + '.' + process.pid + '.tmp'
    await writeFile(temp, text, { flag: 'wx' })
    await rename(temp, path)
  }
}

async function main(args) {
  if (args.length > 1 || args.some(a => !['--publish', '--hproxy'].includes(a))) {
    throw new Error('Usage: node sync.mjs [--hproxy | --publish]')
  }
  const other = args.includes('--hproxy')
  const publish = args.includes('--publish')
  const directory = other ? 'alternate' : 'current'
  let previous = {}
  try {
    previous = JSON.parse(await readFile(join(publish ? 'data' : directory, 'metadata.json'), 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Cannot read previous metadata')
  }
  const snapshot = await collect({ other })
  const result = render(snapshot, previous, other)
  await save(directory, result.current)
  if (publish) await save('data', result.raw)
  console.log(`${result.meta.count} rows, source ${snapshot.sourceUpdatedAt}, ${result.changed ? 'updated' : 'unchanged'}`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message.startsWith('No fresh') ? error.message : 'Could not write the snapshot. Check the directory and arguments.')
    process.exitCode = 1
  })
}
