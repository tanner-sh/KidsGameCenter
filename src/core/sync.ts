import { ref } from 'vue'
import { get, set } from 'idb-keyval'
import { request, live } from '../client'
import { slotInfo } from './registry'
import {
  state,
  offline,
  mode,
  profile,
  choices,
  defaults,
  message,
  playing,
  opened,
  badges,
  stars,
  shop,
} from './profile'
import { slotValue, writeSlot, pending, scan, mark, acknowledge } from './storage'
export function save() {
  if (state.value !== 'ready') return
  localStorage[cacheKey()] = JSON.stringify(profile)
}
let device = '',
  busy = false,
  retry = false,
  connect: (() => void) | undefined
const cacheKey = () => 'forest:' + device + ':' + profile.id
type Slot = { slot: string; rev: number; value: string | null }
let versions: Record<string, number> = {},
  baseline: Record<string, string | null> = {}
async function receive(data: any, sent: Slot[]) {
  mode.value = data.mode
  choices.value = data.choices || []
  if (data.state !== 'ready') {
    state.value = data.state
    localStorage.removeItem('forest-offline')
    return
  }
  const changed = profile.id !== data.profile.id || device !== data.device
  device = data.device
  if (changed) {
    scan()
    Object.assign(
      profile,
      defaults(),
      JSON.parse(localStorage['forest:' + device + ':' + data.profile.id] || '{}'),
    )
    versions = JSON.parse(localStorage['rev:' + data.profile.id] || '{}')
    baseline = (await get('base:' + data.profile.id)) || {}
  }
  Object.assign(profile, data.profile, { others: data.others })
  if (changed) confirmed.clear()
  for (const row of data.own || []) {
    const date = row.date.split('-').map(Number).join('-')
    confirmed.set(date + ':' + row.game, row.seconds + ':' + row.plays)
    const usage = (profile.usage[date] ??= {})
    const plays = (profile.plays[date] ??= {})
    usage[row.game] = Math.max(usage[row.game] || 0, row.seconds)
    plays[row.game] = Math.max(plays[row.game] || 0, row.plays)
  }
  stars.value = data.stars
  badges.value = data.badges
  shop.value = data.shop
  let dirty = false
  for (const s of data.saves as Slot[]) {
    // Keep data for retired or newer games on the server until its module is available.
    if (s.slot !== 'prefs' && s.slot !== 'skills' && !slotInfo.has(s.slot)) continue
    const key = 'play-' + profile.id + '-' + s.slot
    const current = await slotValue(profile, s.slot)
    if (s.rev === versions[s.slot] && !sent.length && (current !== null || baseline[s.slot] === null))
      continue
    const outgoing = sent.find((x) => x.slot === s.slot)
    if (
      s.slot !== 'skills' &&
      !s.slot.endsWith('-best') &&
      outgoing &&
      outgoing.value !== s.value &&
      current !== s.value
    ) {
      await set('conflict:' + key + ':' + Date.now(), current)
      message.value = '另一台设备也保存了进度，本机副本已备份'
    }
    if (s.slot === 'skills' && current && s.value) {
      const merged = JSON.stringify([...new Set([...JSON.parse(s.value), ...JSON.parse(current)])])
      if (merged !== current) await writeSlot(profile.id, s.slot, merged)
      if (merged !== s.value) mark(s.slot)
      baseline[s.slot] = s.value
      versions[s.slot] = s.rev
      dirty = true
      continue
    }
    const updated = outgoing && current !== outgoing.value
    if (
      !updated &&
      current !== s.value &&
      !(s.slot.endsWith('-best') && s.value !== null && Number(current) > Number(s.value))
    ) {
      if (!outgoing && current !== null && current !== (baseline[s.slot] ?? null))
        await set('conflict:' + key + ':' + Date.now(), current)
      if (s.slot === 'prefs' && s.value) {
        const prefs = JSON.parse(s.value)
        profile.favorites = prefs.favorites
        profile.recent = prefs.recent
      } else await writeSlot(profile.id, s.slot, s.value)
      if (
        opened.value &&
        slotInfo.get(s.slot)?.game.id === opened.value &&
        slotInfo.get(s.slot)?.type !== 'max'
      )
        resetRound.value++
    }
    if (updated || current !== s.value) mark(s.slot)
    versions[s.slot] = s.rev
    baseline[s.slot] = s.value
    dirty = true
  }
  if (dirty) {
    localStorage['rev:' + profile.id] = JSON.stringify(versions)
    await set('base:' + profile.id, baseline)
  }
  state.value = 'ready'
  if (data.offline)
    localStorage['forest-offline'] = JSON.stringify({
      device,
      id: profile.id,
      until: Date.now() + 86400000,
    })
  else localStorage.removeItem('forest-offline')
  save()
  if (!connect)
    connect = live(false, () => {
      if (state.value !== 'select') void refreshControl()
    })
  else connect()
}
export const resetRound = ref(0)
export async function sync(op = 'play', extra: Record<string, unknown> = {}): Promise<void> {
  if (busy) {
    if (op === 'play') {
      retry = true
      return
    }
    await new Promise((r) => setTimeout(r, 80))
    return sync(op, extra)
  }
  busy = true
  const sent: Slot[] = []
  const startSequence = sequence
  try {
    const ready = state.value === 'ready' && op === 'play'
    if (ready) {
      for (const date of Object.keys(profile.usage)) {
        if (new Date(date.replaceAll('-', '/')).getTime() < Date.now() - 35 * 86400000) {
          delete profile.usage[date]
          delete profile.plays[date]
        }
      }
      let bytes = 0
      for (const [slot, changeId] of [...pending]) {
        if (sent.length >= 20) break
        const value = await slotValue(profile, slot)
        if (value && value.length > 2000000) {
          acknowledge(slot, changeId)
          message.value = '存档较大，仅保存在本机'
          continue
        }
        if (value === (baseline[slot] ?? null)) {
          acknowledge(slot, changeId)
          continue
        }
        const change = { slot, value, rev: versions[slot] || 0 }
        const size = new Blob([JSON.stringify(change)]).size
        if (size > 4500000) {
          acknowledge(slot, changeId)
          message.value = '存档较大，仅保存在本机'
          continue
        }
        if (bytes + size > 4500000) break
        bytes += size
        sent.push(change)
      }
    }
    const delta = ready ? usageDelta() : {}
    const data = await request(op, {
      ...extra,
      ...(ready
        ? {
            id: profile.id,
            game: playing.value,
            ...delta,
            saves: sent,
            revs: versions,
          }
        : {}),
    })
    if (ready && startSequence !== sequence) {
      retry = true
      return
    }
    offline.value = false
    await receive(data, sent)
  } catch (e: any) {
    if (e.status && op === 'play' && sent.length) {
      try {
        const data = await request('play', {
          id: profile.id,
          revs: versions,
          game: playing.value,
          usage: profile.usage,
          plays: profile.plays,
        })
        await receive(data, [])
      } catch {
        state.value = 'offline'
      }
    }
    if (e.status) {
      message.value = e.message
      if (op === 'play' && state.value === 'loading') state.value = 'unbound'
    } else {
      offline.value = true
      const grant = JSON.parse(localStorage['forest-offline'] || 'null')
      if (grant && grant.until > Date.now() && localStorage['forest:' + grant.device + ':' + grant.id]) {
        if (state.value !== 'ready') {
          confirmed.clear()
          scan()
          device = grant.device
          Object.assign(
            profile,
            defaults(),
            JSON.parse(localStorage['forest:' + device + ':' + grant.id]),
          )
          versions = JSON.parse(localStorage['rev:' + profile.id] || '{}')
          baseline = (await get('base:' + profile.id)) || {}
          mode.value = 'single'
          state.value = 'ready'
        }
      } else state.value = 'offline'
    }
  } finally {
    busy = false
    if (retry) {
      retry = false
      void sync()
    }
  }
}

const confirmed = new Map<string, string>()
function usageDelta() {
  const usage: ChildUsage = {},
    plays: ChildUsage = {}
  for (const [date, row] of Object.entries(profile.usage)) {
    for (const [id, seconds] of Object.entries(row)) {
      const count = profile.plays[date]?.[id] || 0
      if (confirmed.get(date + ':' + id) === seconds + ':' + count) continue
      ;(usage[date] ??= {})[id] = seconds
      ;(plays[date] ??= {})[id] = count
    }
  }
  return { usage, plays }
}
type ChildUsage = typeof profile.usage
let sequence = 0
export async function refreshControl() {
  if (!busy || state.value !== 'ready') return sync()
  const seq = ++sequence,
    id = profile.id
  try {
    const data = await request('control', { id, game: playing.value })
    if (seq !== sequence || id !== profile.id) return
    if (data.state !== 'ready') {
      state.value = data.state
      localStorage.removeItem('forest-offline')
    } else if (data.profile.id === id) Object.assign(profile, data.profile)
  } catch {
    /* The normal sync path handles offline grants. */
  } finally {
    void sync()
  }
}
