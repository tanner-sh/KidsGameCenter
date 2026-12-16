import { ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import { games, byId } from './core/registry'
type FileEntry = { url: string; hash: string; bytes: number }
type Pack = { version: string; files: FileEntry[] }
const bucket = 'forest-packs-v2'
let packs: Record<string, Pack> = {}
export const ready = ref(false),
  update = ref(false),
  downloaded = ref<string[]>([]),
  bytes = ref(0)
export const autoDownload = ref(localStorage['forest-auto-download'] !== 'off')
export const downloading = ref('')
export const persistent = ref<boolean | null>(null)
const failed = ref(new Set<string>())
const excluded = (id: string) => 'forest-skip-pack:' + id
export function setAutoDownload(enabled: boolean) {
  localStorage['forest-auto-download'] = enabled ? 'on' : 'off'
  autoDownload.value = enabled
}
export async function requestPersistence() {
  if (!navigator.storage?.persist || persistent.value) return
  try {
    persistent.value = (await navigator.storage.persisted()) || (await navigator.storage.persist())
  } catch {
    persistent.value = false
  }
}
export function packLabel(id: string) {
  if (!ready.value) return '未校验'
  if (downloading.value === id) return '下载中…'
  if (downloaded.value.includes(id)) return '已下载'
  return failed.value.has(id) ? '下载失败，请联网重试' : '未完整下载'
}
const apply = registerSW({
  onNeedRefresh() {
    update.value = true
  },
})
export function upgrade() {
  void apply(true)
}
// Standalone (home-screen) apps have no browser reload button: check for a new build, then reload.
export async function refreshApp() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    await reg?.update()
    if (reg?.waiting) return void apply(true)
  } catch {
    /* Offline: fall through to a plain reload. */
  }
  location.reload()
}
async function matches(response: Response | undefined, file: FileEntry) {
  if (!response?.ok) return false
  const data = await response.arrayBuffer()
  if (data.byteLength !== file.bytes) return false
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('') === file.hash
}
function status(id: string, ok: boolean) {
  const set = new Set(downloaded.value)
  if (ok) set.add(id)
  else set.delete(id)
  downloaded.value = [...set]
  const sizes = new Map<string, number>()
  for (const name of set) for (const file of packs[name].files) sizes.set(file.url, file.bytes)
  bytes.value = Array.from(sizes.values()).reduce((a, b) => a + b, 0)
}
async function verify(id: string, download = false, verified = new Set<string>(), signal?: AbortSignal) {
  const cache = await caches.open(bucket)
  const pack = packs[id],
    game = byId.get(id)
  if (!game?.offline || !pack || pack.version !== game.version) return false
  for (const file of pack.files) {
    if (signal?.aborted) return false
    if (verified.has(file.hash + file.url)) continue
    if (await matches(await cache.match(file.url), file)) {
      verified.add(file.hash + file.url)
      continue
    }
    status(id, false)
    if (!download) return false
    await cache.delete(file.url)
    let ok = false
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      if (signal?.aborted) return false
      try {
        const res = await fetch(file.url, { cache: 'reload', signal: AbortSignal.timeout(15000) })
        if (await matches(res.clone(), file)) {
          await cache.put(file.url, res)
          ok = await matches(await cache.match(file.url), file)
        }
      } catch {
        /* Retry transient network and cache write errors. */
      }
      if (!ok) await cache.delete(file.url)
    }
    if (!ok) throw Error(game.name + ' 下载失败，请检查网络或可用空间')
  }
  status(id, true)
  return true
}
async function initialize() {
  if (!navigator.serviceWorker.controller) return
  ready.value = false
  const res = await fetch('/packs.json')
  if (!res.ok) throw Error('资源清单不可用')
  packs = await res.json()
  downloaded.value = []
  bytes.value = 0
  const cache = await caches.open(bucket)
  const urls = new Set(Object.values(packs).flatMap((p) => p.files.map((f) => f.url)))
  // 构建后的文件名可能随依赖改变。按内容复用旧资源，再清理过期路径。
  const stale = (await cache.keys()).filter((req) => !urls.has(new URL(req.url).pathname))
  if (stale.length) {
    const files = Object.values(packs).flatMap((p) => p.files)
    for (const req of stale) {
      const old = await cache.match(req)
      if (old) {
        const size = (await old.clone().arrayBuffer()).byteLength
        for (const file of files) {
          if (
            file.bytes === size &&
            !(await cache.match(file.url)) &&
            (await matches(old.clone(), file))
          )
            await cache.put(file.url, old.clone())
        }
      }
      await cache.delete(req)
    }
  }
  const verified = new Set<string>()
  for (const game of games) await verify(game.id, false, verified)
  ready.value = true
}
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.storage
    ?.persisted?.()
    .then((v) => (persistent.value = v))
    .catch(() => {})
  const init = () =>
    void initialize().catch(() => {
      ready.value = false
    })
  navigator.serviceWorker.addEventListener('controllerchange', init)
  if (navigator.serviceWorker.controller) init()
}
export async function remember(id: string) {
  if (ready.value && !downloaded.value.includes(id)) await verify(id).catch(() => status(id, false))
}
// 单队列避免自动下载、手动操作同时改写共享资源。
let queue = Promise.resolve()
function enqueue(task: () => Promise<void>) {
  const result = queue.then(task)
  queue = result.catch(() => {})
  return result
}
async function install(id: string, signal?: AbortSignal) {
  failed.value.delete(id)
  downloading.value = id
  try {
    if (!ready.value || !(await verify(id, true, undefined, signal))) throw Error('请刷新页面后重试')
  } finally {
    downloading.value = ''
  }
}
export function downloadPack(id: string) {
  localStorage.removeItem(excluded(id))
  void requestPersistence()
  return enqueue(() => install(id))
}

export async function prefetch(ids: string[], signal: AbortSignal) {
  if (!ready.value || !autoDownload.value || !navigator.onLine) return
  if (!localStorage['forest-persist-requested'] && typeof navigator.storage?.persist === 'function') {
    localStorage['forest-persist-requested'] = '1'
    void requestPersistence()
  }
  for (const id of ids) {
    if (signal.aborted) return
    await enqueue(async () => {
      if (
        signal.aborted ||
        !ready.value ||
        !autoDownload.value ||
        !navigator.onLine ||
        localStorage[excluded(id)] ||
        downloaded.value.includes(id)
      )
        return
      try {
        await install(id, signal)
      } catch {
        if (!signal.aborted) failed.value.add(id)
      }
    })
  }
}

export function removePack(id: string) {
  localStorage[excluded(id)] = '1'
  return enqueue(async () => {
    const cache = await caches.open(bucket)
    failed.value.delete(id)
    status(id, false)
    const keep = new Set(downloaded.value.flatMap((i) => packs[i].files.map((f) => f.url)))
    for (const file of packs[id].files) if (!keep.has(file.url)) await cache.delete(file.url)
  })
}
