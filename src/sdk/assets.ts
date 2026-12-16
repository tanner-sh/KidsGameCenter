import type { ResourceScope } from '../runtime/ResourceScope'
type Entry = { refs: number; bytes: number; data: Promise<Blob> }
const cache = new Map<string, Entry>()
function evict() {
  let size = Array.from(cache.values()).reduce((n, x) => n + x.bytes, 0)
  for (const [url, x] of cache) {
    if (size <= 32 * 1024 * 1024) break
    if (!x.refs) {
      size -= x.bytes
      cache.delete(url)
    }
  }
}
export function assets(scope: ResourceScope) {
  const used = new Map<string, Entry>()
  scope.own(() => {
    for (const item of used.values()) item.refs--
    used.clear()
    evict()
  })
  async function load(url: string) {
    scope.signal.throwIfAborted()
    let item = used.get(url)
    if (!item) {
      item = cache.get(url)
      if (!item) {
        const entry: Entry = {
          refs: 0,
          bytes: 0,
          data: fetch(url)
            .then((r) => {
              if (!r.ok) throw Error('资源下载失败')
              return r.blob()
            })
            .then((blob) => {
              entry.bytes = blob.size
              evict()
              return blob
            })
            .catch((e) => {
              cache.delete(url)
              used.delete(url)
              throw e
            }),
        }
        item = entry
      }
      cache.delete(url)
      cache.set(url, item)
      item.refs++
      used.set(url, item)
    }
    const data = await item.data
    scope.signal.throwIfAborted()
    return data
  }
  return {
    load,
    async image(url: string) {
      const bitmap = await createImageBitmap(await load(url))
      scope.own(() => bitmap.close())
      scope.signal.throwIfAborted()
      return bitmap
    },
  }
}
