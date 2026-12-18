import { get, set, createStore } from 'idb-keyval'
import {
  fileKey,
  prefix,
  gameCache,
  shellCache,
  validateManifest,
  type Manifest,
  type Release,
  type FileEntry,
  type Inventory,
  unique,
  selectedFiles,
} from './protocol'

export const store = createStore('forest-updates', 'launch')
const oldBucket = 'forest-packs-v2'
const cached = new Map<string, Manifest>()
export async function manifest(id: string) {
  if (cached.has(id)) return cached.get(id)!
  const data = await get<Manifest>('build:' + id, store)
  if (!data) throw Error('本机缺少版本清单')
  cached.set(id, data)
  return data
}
async function digest(data: ArrayBuffer) {
  const bytes = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}
async function network(path: string, background = false) {
  const response = await fetch(path, {
    cache: 'no-store',
    redirect: 'error',
    priority: background ? 'low' : 'auto',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok || response.status !== 200) throw Error('下载失败，请联网重试')
  return response
}
export async function readManifest(r: Release) {
  const body = await (await network(r.manifest)).arrayBuffer()
  if ((await digest(body)) !== r.hash) throw Error('版本清单校验失败')
  const data: Manifest = JSON.parse(new TextDecoder().decode(body))
  validateManifest(data, r)
  return data
}
export async function fetchManifest(r: Release) {
  const data = await readManifest(r)
  await set('build:' + r.id, data, store)
  cached.set(r.id, data)
  return data
}
async function matches(res: Response, file: FileEntry) {
  const bytes = await res.arrayBuffer()
  return bytes.byteLength === file.bytes && (await digest(bytes)) === file.hash
}
// Cache by content, not by release URL. Reconstruct the response so a copied JS
// chunk resolves its relative dependencies from the requested release.
function asLocal(res: Response) {
  const headers = new Headers()
  for (const name of ['content-type', 'content-security-policy', 'x-content-type-options']) {
    const value = res.headers.get(name)
    if (value) headers.set(name, value)
  }
  return new Response(res.body, { headers })
}
async function verified(cache: Cache, file: FileEntry) {
  const hit = await cache.match(fileKey(file))
  if (!hit) return false
  if (await matches(hit, file)) return true
  await cache.delete(fileKey(file))
  return false
}
async function importOld(cache: Cache, files: FileEntry[]) {
  if (!files.length || !(await caches.has(oldBucket))) return
  const legacy = await caches.open(oldBucket)
  const missing = new Map<string, FileEntry>()
  for (const f of unique(files)) if (!(await cache.match(fileKey(f)))) missing.set(f.hash, f)
  if (!missing.size) return
  const sizes = new Set([...missing.values()].map((f) => f.bytes))
  for (const req of await legacy.keys()) {
    const r = await legacy.match(req)
    if (!r?.ok) continue
    const data = await r.clone().arrayBuffer()
    if (!sizes.has(data.byteLength)) continue
    const hash = await digest(data)
    const entry = missing.get(hash)
    if (entry && data.byteLength === entry.bytes) {
      await cache.put(fileKey(entry), asLocal(r))
      missing.delete(hash)
    }
    if (!missing.size) break
  }
}

const pending = new Map<string, Promise<void>>()
export async function ensure(id: string, file: FileEntry, cache: Cache, background = false) {
  const key = fileKey(file)
  const lock = id + ':' + key
  if (pending.has(lock)) return pending.get(lock)!
  const request = async () => {
    const res = await network(prefix(id) + file.url, background)
    if (!(await matches(res.clone(), file))) throw Error('文件校验失败 ' + file.url)
    await cache.put(key, asLocal(res))
    if (!(await verified(cache, file))) throw Error('缓存写入失败')
  }
  const task = request().finally(() => pending.delete(lock))
  pending.set(lock, task)
  return task
}
export async function missingFiles(files: FileEntry[], games: boolean) {
  const cache = await caches.open(games ? gameCache : shellCache)
  const missing: FileEntry[] = []
  for (const f of unique(files)) if (!(await verified(cache, f))) missing.push(f)
  return missing
}
export async function inventory(m: Manifest, migrate = false): Promise<Inventory> {
  const files = selectedFiles(m, Object.keys(m.games))
  const cache = await caches.open(gameCache)
  if (migrate) await importOld(cache, files)
  const missing = new Set((await missingFiles(files, true)).map((f) => f.hash))
  const games = Object.keys(m.games).filter((id) => m.games[id].files.every((f) => !missing.has(f.hash)))
  const bytes = selectedFiles(m, games).reduce((total, file) => total + file.bytes, 0)
  return { games, bytes }
}
export async function fill(
  m: Manifest,
  ids: string[],
  auto: boolean,
  large: boolean,
  step: (percent: number) => boolean,
) {
  const shell = await missingFiles(m.shell, false)
  const game = await missingFiles(selectedFiles(m, ids), true)
  const files = [...shell, ...game]
  const total = files.reduce((sum, file) => sum + file.bytes, 0)
  let done = 0
  for (const file of files) {
    if (!step(Math.round((done / total) * 100))) return '等待回到大厅'
    if (!auto && game.includes(file)) return '已关闭自动下载，等待家长更新离线游戏'
    if (!large && file.bytes > 250000) return '较大的文件将在回到大厅后下载'
    try {
      await ensure(m.id, file, await caches.open(game.includes(file) ? gameCache : shellCache), true)
    } catch (error) {
      if ((error as Error).name === 'QuotaExceededError') {
        const remaining = Math.ceil((total - done) / 1048576)
        throw new DOMException(
          '本机空间不足，剩余文件约 ' + remaining + ' MB，请释放空间',
          'QuotaExceededError',
        )
      }
      throw error
    }
    done += file.bytes
  }
  step(100)
  return ''
}
export async function clearPack(m: Manifest, game: string, keep: string[], pinned: Manifest[]) {
  const cache = await caches.open(gameCache)
  const used = new Set(
    [
      ...selectedFiles(m, keep),
      ...pinned.flatMap((p) =>
        selectedFiles(
          p,
          Object.keys(p.games).filter((g) => g !== game),
        ),
      ),
    ].map((file) => file.hash),
  )
  for (const file of m.games[game].files) if (!used.has(file.hash)) await cache.delete(fileKey(file))
}
export async function collect(keep: Manifest[]) {
  for (const bucket of [gameCache, shellCache]) {
    const cache = await caches.open(bucket)
    const referenced = new Set(
      keep
        .flatMap((m) => (bucket === gameCache ? selectedFiles(m, Object.keys(m.games)) : m.shell))
        .map(fileKey),
    )
    for (const req of await cache.keys())
      if (!referenced.has(new URL(req.url).pathname)) await cache.delete(req)
  }
  for (const id of cached.keys()) if (!keep.some((m) => m.id === id)) cached.delete(id)
}
export async function asset(m: Manifest, path: string) {
  const shell = m.shell.find((file) => file.url === path)
  const file =
    shell ||
    Object.values(m.games)
      .flatMap((p) => p.files)
      .find((f) => f.url === path)
  if (!file) return
  const cache = await caches.open(shell ? shellCache : gameCache)
  const hit = await cache.match(fileKey(file))
  if (hit && (!shell || (await matches(hit.clone(), file)))) return hit
  if (hit) await cache.delete(fileKey(file))
  await ensure(m.id, file, cache)
  return cache.match(fileKey(file))
}
