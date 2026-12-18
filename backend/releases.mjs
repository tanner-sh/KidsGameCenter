import { resolve, join } from 'node:path'
import {
  mkdtempSync,
  readFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
  statSync,
  renameSync,
  rmSync,
  cpSync,
  utimesSync,
} from 'node:fs'
import { createHash } from 'node:crypto'

const validId = /^\d{14}-[0-9a-f]{8}$/
const read = (path) => JSON.parse(readFileSync(path))
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

export function verifyRelease(dir) {
  const release = read(join(dir, 'release.json'))
  const manifest = join(dir, 'release-manifest.json')
  if (
    !validId.test(release.id) ||
    release.hash !== hash(manifest) ||
    release.manifest !== '/releases/' + release.id + '/release-manifest.json'
  )
    throw Error('发布清单损坏')
  const { id, shell, games } = read(manifest)
  if (id !== release.id || !existsSync(join(dir, 'sw.js'))) throw Error('缺少发布文件')
  const checked = new Set()
  for (const file of [...shell, ...Object.values(games).flatMap((pack) => pack.files)]) {
    const path = resolve(dir, '.' + file.url)
    if (!path.startsWith(dir + '/')) throw Error('无效发布路径')
    if (!checked.has(path) && (statSync(path).size !== file.bytes || hash(path) !== file.hash))
      throw Error('发布文件校验失败 ' + file.url)
    checked.add(path)
  }
  return release
}

// A private static-only volume survives image replacement. Nothing here points at the family data volume.
export function publish(root, archive = process.env.RELEASE_DIR) {
  const release = verifyRelease(root)
  if (!archive) return { release, root }
  const store = resolve(archive)
  mkdirSync(store, { recursive: true })
  const current = join(store, release.id)
  if (!existsSync(current)) {
    const tmp = mkdtempSync(join(store, '.stage-' + release.id + '-'))
    try {
      cpSync(root, tmp, { recursive: true, dereference: true, force: false, errorOnExist: true })
      verifyRelease(tmp)
      renameSync(tmp, current)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
  if (verifyRelease(current).hash !== release.hash) throw Error('发布标识冲突')
  const now = Date.now()
  utimesSync(current, new Date(now), new Date(now))
  const history = readdirSync(store)
    .filter((name) => validId.test(name) && name !== release.id)
    .map((name) => ({ name, mtime: statSync(join(store, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
  for (const { name, mtime } of history.slice(2)) {
    if (now - mtime > 7 * 86400000) rmSync(join(store, name), { recursive: true })
  }
  return { release, root: current, store, history: history.map((r) => r.name) }
}

export function staticPath(deployed, path) {
  const { root, store, release, history } = deployed
  const parts = /^\/releases\/(\d{14}-[0-9a-f]{8})(\/.*)$/.exec(path)
  let dir = root
  if (parts) {
    if (parts[1] !== release.id) {
      if (!store) return
      dir = join(store, parts[1])
    }
    path = parts[2]
  }
  if (path.startsWith('/.') || path.includes('/.') || path.includes('\\')) return
  const asset = resolve(dir, '.' + path)
  if (!asset.startsWith(dir + '/')) return
  if (existsSync(asset)) return asset
  // Pre-updater pages used unversioned Vite chunk URLs.
  if (!parts && store && /^\/(assets\/[\w.-]+|workbox-[\da-f]+\.js)$/.test(path)) {
    for (const name of ['legacy', ...history]) {
      const old = join(store, name, path)
      if (existsSync(old)) return old
    }
  }
}
