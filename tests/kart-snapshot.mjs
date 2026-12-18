// Read the real checkpoint or seed a specific saved course in the isolated test profile.
export function kartSnapshot(page, id, slot, value, version = 2) {
  return page.evaluate(
    async ({ key, value, version }) => {
      const db = await new Promise((ok, fail) => {
        const req = indexedDB.open('keyval-store')
        req.onsuccess = () => ok(req.result)
        req.onerror = () => fail(req.error)
      })
      try {
        return await new Promise((ok, fail) => {
          const write = value !== undefined
          const tx = db.transaction('keyval', write ? 'readwrite' : 'readonly')
          const store = tx.objectStore('keyval')
          if (write) {
            store.put(value, key)
            store.put(version, 'schema:' + key)
          }
          const read = store.get(key)
          tx.oncomplete = () => ok(read.result)
          tx.onabort = () => fail(tx.error)
        })
      } finally {
        db.close()
      }
    },
    { key: 'play-' + id + '-' + slot, value, version },
  )
}
