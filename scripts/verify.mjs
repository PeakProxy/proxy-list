import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const { assets } = JSON.parse(readFileSync(process.argv[2], 'utf8'))
for (const name of ['proxies.csv', 'proxies.json', 'proxies.txt', 'metadata.json']) {
  const file = readFileSync('current/' + name)
  const asset = assets.find(item => item.name === name)
  const hash = 'sha256:' + createHash('sha256').update(file).digest('hex')
  if (asset?.state !== 'uploaded' || asset.size !== file.length || asset.digest !== hash) {
    throw new Error('Unconfirmed release file: ' + name)
  }
}
console.log('Verified four release file digests.')
