import { ref } from 'vue'
import { state, allowed, opened, offline } from './core/profile'
import { buildId, scene, send, startUpdater } from './updates/client'
import type { Inventory } from './updates/protocol'

export const ready = ref(false),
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
  window.dispatchEvent(new Event('forest-pack-policy'))
}
export async function requestPersistence() {
  if (!navigator.storage?.persist || persistent.value) return
  try {
    persistent.value = (await navigator.storage.persisted()) || (await navigator.storage.persist())
  } catch {}
}
export function packLabel(id: string) {
  if (!ready.value) return '未校验'
  if (downloading.value === id) return '下载中…'
  if (downloaded.value.includes(id)) return '已下载'
  if (offline.value) return '联网后下载'
  return failed.value.has(id) ? '下载失败，请联网重试' : '未完整下载'
}
function receive(result: Inventory) {
  downloaded.value = result.games.filter((id) => !localStorage[excluded(id)])
  bytes.value = result.bytes
}
export function startOffline() {
  void navigator.storage
    ?.persisted?.()
    .then((value) => (persistent.value = value))
    .catch(() => {})
  startUpdater(
    () => ({
      required: downloaded.value.filter(
        (id) => (state.value !== 'ready' || allowed(id)) && !localStorage[excluded(id)],
      ),
      auto: localStorage['forest-auto-download'] !== 'off',
      playing: scene.value === 'game',
      onlineRoom:
        opened.value === 'ludo' && !!document.querySelector('.room-code,.code-tag,.room-panel'),
    }),
    async () => {
      ready.value = false
      receive(
        await send<Inventory>({
          type: 'inventory',
          id: buildId,
          excluded: Object.keys(localStorage)
            .filter((key) => key.startsWith(excluded('')))
            .map((key) => key.slice(excluded('').length)),
        }),
      )
      ready.value = true
    },
  )
}
export async function remember(game: string) {
  if (!ready.value || downloaded.value.includes(game) || localStorage[excluded(game)]) return
  try {
    receive(await send<Inventory>({ type: 'remember', id: buildId, game }))
  } catch {}
}
let queue = Promise.resolve()
function enqueue(task: () => Promise<void>) {
  const result = queue.then(task)
  queue = result.catch(() => {})
  return result
}
async function install(game: string) {
  failed.value.delete(game)
  downloading.value = game
  try {
    if (!ready.value) throw Error('等待本机缓存校验')
    receive(await send<Inventory>({ type: 'download', id: buildId, game }))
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
        await install(id)
      } catch {
        if (!signal.aborted) failed.value.add(id)
      }
    })
  }
}
export function removePack(game: string) {
  localStorage[excluded(game)] = '1'
  return enqueue(async () => {
    failed.value.delete(game)
    const keep = downloaded.value.filter((id) => id !== game)
    receive(await send<Inventory>({ type: 'remove', id: buildId, game, keep }))
    window.dispatchEvent(new Event('forest-pack-policy'))
  })
}
