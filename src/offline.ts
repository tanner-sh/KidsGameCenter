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
async function verify(id: string, download = false, verified = new Set<string>()) {
  const cache = await caches.open(bucket)
  const pack = packs[id],
    game = byId.get(id)
  if (!game?.offline || !pack || pack.version !== game.version) return false
  for (const file of pack.files) {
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
  const res = await fetch('/packs.json')
  if (!res.ok) throw Error('资源清单不可用')
  packs = await res.json()
  downloaded.value = []
  const cache = await caches.open(bucket)
  const urls = new Set(Object.values(packs).flatMap((p) => p.files.map((f) => f.url)))
  for (const req of await cache.keys()) if (!urls.has(new URL(req.url).pathname)) await cache.delete(req)
  const verified = new Set<string>()
  for (const game of games) await verify(game.id, false, verified)
  ready.value = true
}
if ('serviceWorker' in navigator && import.meta.env.PROD) {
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
export async function downloadPack(id: string) {
  if (!ready.value || !(await verify(id, true))) throw Error('请刷新页面后重试')
}
export async function removePack(id: string) {
  const cache = await caches.open(bucket)
  status(id, false)
  const keep = new Set(downloaded.value.flatMap((i) => packs[i].files.map((f) => f.url)))
  for (const file of packs[id].files) if (!keep.has(file.url)) await cache.delete(file.url)
}
