import { get, set, del, setMany } from 'idb-keyval'
import { checkpoint, forgetWrite, track } from '../updates/barrier'
import { slotKey } from '../../shared/catalog.mjs'
import { games, slotInfo, slots, type Game } from './registry'
import { profile, message, type Child } from './profile'

export const pending = new Map<string, number>()
let revision = 0
// A remote update can remount the game. Its old beforeClose hook must not restore a stale snapshot.
const replacedAt = new Map<string, number>()
export function invalidateSlot(slot: string) {
  replacedAt.set(slot, ++revision)
  forgetWrite(keyFor(profile.id, slot))
}
export const mark = (slot: string) => pending.set(slot, ++revision)
export function acknowledge(slot: string, change: number) {
  if (pending.get(slot) === change) pending.delete(slot)
}
export function scan() {
  pending.clear()
  for (const slot of slots) mark(slot)
}
const keyFor = (id: string, slot: string) => 'play-' + id + '-' + slot
const large = (slot: string) => slotInfo.get(slot)?.type === 'json'
export async function slotValue(p: Child, slot: string) {
  const key = keyFor(p.id, slot)
  if (slot === 'skills' && localStorage[key]) {
    return JSON.stringify(
      JSON.parse(localStorage[key]).filter((k: string) => games.some((g) => g.achievements.includes(k))),
    )
  }
  if (!large(slot)) return localStorage.getItem(key)
  const data = await get(key)
  return data === undefined ? null : JSON.stringify(data)
}
export async function writeSlot(id: string, slot: string, value: string | null) {
  const key = keyFor(id, slot)
  if (!large(slot)) {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return
  }
  if (value === null) await del(key)
  else await set(key, JSON.parse(value))
}
export function hasBadge(label: string) {
  const value = localStorage.getItem(keyFor(profile.id, 'skills'))
  if (!value) return false
  try {
    const labels: unknown = JSON.parse(value)
    return Array.isArray(labels) && labels.includes(label)
  } catch {
    return false
  }
}
export function badge(label: string) {
  const key = keyFor(profile.id, 'skills')
  const skills = new Set<string>(JSON.parse(localStorage[key] || '[]'))
  if (skills.has(label)) return
  skills.add(label)
  mark('skills')
  const id = profile.id
  void checkpoint(key, () => writeSlot(id, 'skills', JSON.stringify([...skills]))).catch(storageError)
}
function storageError() {
  message.value = '本机存储空间不足，进度可能未保存'
}
export function storage(game: Game, level: number, signal: AbortSignal) {
  const id = profile.id
  const openedAt = revision
  const incompatible = new Set<string>()
  function key(name: string) {
    signal.throwIfAborted()
    if (profile.id !== id) throw Error('档案已切换')
    const slot = slotKey(game.id, level, name)
    if (!slotInfo.has(slot)) throw Error('未注册存档 ' + name)
    return slot
  }
  function read<T>(name = 'progress'): T | null {
    const slot = key(name)
    if (large(slot)) throw Error('请使用 load 读取异步存档')
    return JSON.parse(localStorage.getItem(keyFor(id, slot)) || 'null')
  }
  async function load<T>(name = 'progress'): Promise<T | null> {
    const slot = key(name)
    if (large(slot)) {
      const version = await get<number>('schema:' + keyFor(id, slot))
      if (version !== undefined && version > game.schemaVersion) {
        incompatible.add(slot)
        throw Error('存档来自更新版本，已保留原进度')
      }
    }
    const value = await slotValue(profile, slot)
    signal.throwIfAborted()
    return value === null ? null : JSON.parse(value)
  }
  async function save(name: string, data: unknown) {
    const slot = key(name)
    if ((replacedAt.get(slot) ?? 0) > openedAt || incompatible.has(slot)) return
    if (game.slots[name] === 'max' && data !== null && Number(data) <= Number(read(name))) return
    mark(slot)
    try {
      const value = data === null ? null : JSON.stringify(data)
      await checkpoint(keyFor(id, slot), async () => {
        if ((replacedAt.get(slot) ?? 0) > openedAt) return
        await writeSlot(id, slot, value)
        if (profile.id === id) mark(slot)
      })
    } catch {
      storageError()
    }
  }
  // Keep both sides of a move and its conflict backup in one IndexedDB transaction.
  async function migrateSlots(updates: { level: number; name: string; data: unknown }[]) {
    if (!updates.length) return
    const changes = updates.map((u) => {
      key(u.name)
      const slot = slotKey(game.id, u.level, u.name)
      if (!large(slot)) throw Error('只能批量迁移已注册的进度')
      return { slot, value: u.data === null ? undefined : JSON.parse(JSON.stringify(u.data)) }
    })
    await checkpoint('migration:' + id + ':' + game.id, async () => {
      if (changes.some((c) => (replacedAt.get(c.slot) ?? 0) > openedAt)) return
      await setMany(changes.map((c) => [keyFor(id, c.slot), c.value]))
      if (profile.id === id) for (const c of changes) mark(c.slot)
    })
  }
  async function migrate(name: string, convert: (old: unknown, version: number) => unknown) {
    const slot = key(name),
      k = keyFor(id, slot)
    const version = (await get<number>('schema:' + k)) ?? 1
    if (version > game.schemaVersion) {
      incompatible.add(slot)
      throw Error('存档来自更新版本，已保留原进度')
    }
    if (version === game.schemaVersion) return
    const old = await load(name)
    const next = old === null ? null : convert(old, version)
    await set('backup:' + version + ':' + k, old)
    key(name)
    await writeSlot(id, slot, next === null ? null : JSON.stringify(next))
    mark(slot)
    await set('schema:' + k, game.schemaVersion)
  }
  return {
    read,
    load,
    save,
    migrate: (name: string, convert: (old: unknown, version: number) => unknown) =>
      track(() => migrate(name, convert)),
    migrateSlots,
    submitScore: (n: number) => save('best', n),
  }
}
