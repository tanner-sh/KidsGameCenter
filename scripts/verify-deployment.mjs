// Read-only verification for an isolated container or the public HTTPS origin.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { validRelease, validateManifest } from '../src/updates/protocol.ts'

const [address = 'http://127.0.0.1:8080', expected] = process.argv.slice(2)
const origin = new URL(address).origin
const hash = (bytes) => createHash('sha256').update(Buffer.from(bytes)).digest('hex')
const get = async (path) => {
  const response = await fetch(origin + path, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  assert.equal(response.status, 200, path)
  return response
}
const json = (buffer) => JSON.parse(Buffer.from(buffer).toString('utf8'))
const api = await get('/api/release')
const release = await api.json()
assert.ok(validRelease(release))
if (expected) assert.equal(release.revision, expected, 'The server is running a different commit')
assert.equal(api.headers.get('x-forest-release'), release.id)
assert.match(api.headers.get('cache-control') || '', /no-store/)
const raw = await (await get(release.manifest)).arrayBuffer()
assert.equal(hash(raw), release.hash)
const m = json(raw)
validateManifest(m, release)
const home = await (await get('/')).text()
assert.ok(home.includes('data-release="' + release.id + '"'))
assert.equal(hash(home), m.shell.find((f) => f.url === '/index.html').hash)
assert.match((await get('/sw.js')).headers.get('content-type') || '', /javascript/)
const files = new Map(
  [...m.shell, ...Object.values(m.games).flatMap((pack) => pack.files)].map((f) => [f.url, f]),
)
let total = 0
for (const file of files.values()) {
  const path = '/releases/' + release.id + file.url
  const r = await get(path)
  assert.match(r.headers.get('cache-control') || '', /immutable/, path)
  const data = await r.arrayBuffer()
  assert.equal(data.byteLength, file.bytes, path)
  assert.equal(hash(data), file.hash, path)
  total += data.byteLength
}
assert.equal(
  (await (await get('/api/release')).json()).id,
  release.id,
  'Release changed during verification',
)
console.log(
  origin,
  release.id,
  release.version,
  files.size,
  'verified files,',
  Object.keys(m.games).length,
  'games,',
  total,
  'bytes',
)
