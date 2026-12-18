// Reload is allowed once the local checkpoint is durable. Waiting for the
// network queue to become empty would prevent upgrading an offline device.
let pending = 0
let lockedUntil = 0
let releaseTimer: ReturnType<typeof setTimeout> | undefined
const failed = new Map<string, () => Promise<void>>()
export const blocked = () => lockedUntil > Date.now()
export const durable = () => !pending && !failed.size
export const hasFailure = () => !!failed.size
export function unlock() {
  if (!lockedUntil) return
  lockedUntil = 0
  clearTimeout(releaseTimer)
  document.getElementById('app')?.removeAttribute('inert')
}
export function lock() {
  if (!durable()) return false
  lockedUntil = Date.now() + 4000
  document.getElementById('app')?.setAttribute('inert', '')
  clearTimeout(releaseTimer)
  releaseTimer = setTimeout(unlock, 4000)
  return true
}
export async function track<T>(task: () => Promise<T>): Promise<T> {
  pending++
  try {
    return await task()
  } finally {
    pending--
  }
}
export function forgetWrite(key: string) {
  failed.delete(key)
  writes.delete(key)
}
const writes = new Map<string, number>()
let sequence = 0
export async function checkpoint(key: string, task: () => Promise<void>) {
  const seq = ++sequence
  writes.set(key, seq)
  try {
    await track(task)
    if (writes.get(key) === seq) failed.delete(key)
  } catch (err) {
    if (writes.get(key) === seq) failed.set(key, () => checkpoint(key, task))
    throw err
  } finally {
    if (writes.get(key) === seq) writes.delete(key)
  }
}
// A second round can finish before a full device has space again. Merge
// against the last in-memory record so a later receipt cannot drop that round.
const unsaved = new Map<string, string>()
export const readLocal = (key: string) => unsaved.get(key) ?? localStorage.getItem(key)
export function saveLocal(key: string, data: string) {
  try {
    localStorage.setItem(key, data)
    unsaved.delete(key)
    failed.delete(key)
  } catch (error) {
    unsaved.set(key, data)
    failed.set(key, async () => saveLocal(key, data))
    throw error
  }
}
export async function retryWrites() {
  for (const [key, retry] of [...failed]) {
    if (failed.get(key) === retry && !writes.has(key)) await retry()
  }
}
