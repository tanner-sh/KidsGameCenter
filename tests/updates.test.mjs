import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  mkdirSync,
  utimesSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import {
  checkpoint,
  durable,
  retryWrites,
  track,
  hasFailure,
  forgetWrite,
} from '../src/updates/barrier.ts'
import { validateManifest, validRelease, selectedFiles } from '../src/updates/protocol.ts'
import { publish, staticPath } from '../backend/releases.mjs'

const id = '20261218000101-aaaa1111'
const digest = (s) => createHash('sha256').update(s).digest('hex')
const file = (url) => ({ url, bytes: 2, hash: digest('ok') })
const manifest = () => ({
  id,
  version: '1',
  shell: ['/index.html', '/guard.js', '/packs.json', '/catalog.json'].map(file),
  games: {
    a: { version: '1', files: [file('/assets/x.js')] },
    b: { version: '1', files: [file('/assets/y.js')] },
  },
})
const descriptor = (data) => ({
  id,
  version: '1',
  protocol: 1,
  hash: digest(JSON.stringify(data)),
  manifest: '/releases/' + id + '/release-manifest.json',
})

test('A checkpoint is required even after the game has unmounted', async () => {
  let done
  const pending = track(() => new Promise((ok) => (done = ok)))
  assert.equal(durable(), false)
  done()
  await pending
  let count = 0
  await assert.rejects(
    checkpoint('player', async () => {
      if (++count === 1) throw Error('quota')
    }),
  )
  assert.equal(durable(), false)
  await retryWrites()
  assert.equal(count, 2)
  assert.equal(durable(), true)
})

test('An older pending write cannot poison a newer save or overwrite remote data', async () => {
  let fail
  const old = checkpoint('slot', () => new Promise((_, reject) => (fail = reject)))
  await checkpoint('slot', async () => {})
  fail(Error('stale'))
  await assert.rejects(old)
  assert.equal(hasFailure(), false)
  let count = 0
  await assert.rejects(
    checkpoint('slot', async () => {
      count++
      throw Error('quota')
    }),
  )
  forgetWrite('slot')
  await retryWrites()
  assert.equal(count, 1)
  assert.equal(durable(), true)
})

test('Release validation rejects bad paths, missing recovery files and conflicting hashes', () => {
  const data = manifest()
  const release = descriptor(data)
  assert.ok(validRelease(release))
  assert.ok(!validRelease({ ...release, manifest: 'https://invalid.example/files.json' }))
  validateManifest(data, release)
  assert.equal(selectedFiles(data, ['a', 'b']).length, 1)
  for (const url of [
    '/../data',
    '//example',
    '/api/release',
    '/x/../../bad',
    '/evil%2f.js',
    '/d\\file.js',
  ]) {
    const bad = manifest()
    bad.games.a.files[0].url = url
    assert.throws(() => validateManifest(bad, release))
  }
  data.games.b.files.push({ ...file('/assets/x.js'), hash: digest('zz') })
  assert.throws(() => validateManifest(data, release))
  assert.throws(() => validateManifest({ ...data, shell: [] }, release))
})

test('Archive retains two previous builds and recent builds, serves old URLs, rejects corruption', () => {
  const root = mkdtempSync(join(tmpdir(), 'forest-archive-'))
  try {
    const dir = join(root, 'dist'),
      store = join(root, 'versions')
    mkdirSync(join(dir, 'assets'), { recursive: true })
    const data = manifest()
    writeFileSync(join(dir, 'sw.js'), 'worker')
    writeFileSync(join(dir, 'release-manifest.json'), JSON.stringify(data))
    writeFileSync(join(dir, 'release.json'), JSON.stringify(descriptor(data)))
    for (const f of [...data.shell, ...Object.values(data.games).flatMap((g) => g.files)])
      writeFileSync(join(dir, f.url), 'ok')
    const history = [1, 2, 3, 4].map((i) => join(store, '2026121800010' + i + '-bbbb1111'))
    history.forEach((path, i) => {
      mkdirSync(join(path, 'assets'), { recursive: true })
      writeFileSync(join(path, 'assets', 'old.js'), 'v' + i)
      const age = (i === 3 ? 1 : 12 - i) * 86400000
      const date = new Date(Date.now() - age)
      utimesSync(path, date, date)
    })
    const deployed = publish(dir, store)
    assert.deepEqual(history.map(existsSync), [false, false, true, true])
    assert.equal(readFileSync(staticPath(deployed, '/assets/old.js'), 'utf8'), 'v3')
    assert.equal(staticPath(deployed, '/releases/' + id + '/../data'), undefined)
    assert.equal(staticPath(deployed, '/.vite/manifest.json'), undefined)
    assert.equal(publish(dir, store).release.id, id)
    writeFileSync(join(dir, 'assets/x.js'), 'xx')
    assert.throws(() => publish(dir, store), /校验失败/)
    assert.equal(readFileSync(join(deployed.root, 'assets/x.js'), 'utf8'), 'ok')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
