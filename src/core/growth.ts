import { ref, computed } from 'vue'
import { saveLocal, readLocal } from '../updates/barrier'
import { dateKey } from '../client'
import { mode, profile, message, unique } from './profile'
import type { GameClock } from '../runtime/GameClock'

import type { Game } from './registry'
import { addMetrics, validateMetrics } from '../../shared/statistics.mjs'
type RecordRow = {
  id: string
  game: string
  mode: string
  date: string
  seconds: number
  [key: string]: string | number
}
type Totals = { game: string; games: number; [key: string]: string | number }
type History = { pending: RecordRow[]; totals: Totals[] }
const revision = ref(0)
function read(): History {
  revision.value
  try {
    const data = JSON.parse(readLocal('rounds:' + profile.id) || 'null')
    if (Array.isArray(data?.pending) && Array.isArray(data?.totals)) return data
  } catch {
    message.value = '本机成长记录无法读取'
  }
  return { pending: [], totals: [] }
}
function write(data: History) {
  try {
    saveLocal('rounds:' + profile.id, JSON.stringify(data))
    revision.value++
  } catch {
    message.value = '本机空间不足，成长记录未保存'
  }
}
export const sendRounds = () => (mode.value === 'guest' ? [] : read().pending.slice(0, 40))
export function receiveGrowth(data: { growth?: Totals[]; receivedRounds?: string[] }) {
  if (!data.growth) return
  const h = read()
  if (!data.receivedRounds?.length && JSON.stringify(h.totals) === JSON.stringify(data.growth)) return
  h.totals = data.growth
  h.pending = h.pending.filter((r) => !data.receivedRounds?.includes(r.id))
  write(h)
}
export function roundTracker(manifest: Game, clock: GameClock, signal: AbortSignal) {
  const { id: game, metrics } = manifest
  const child = profile.id
  const totals = computed(() => {
    const h = read()
    const row = { ...h.totals.find((r) => r.game === game) } as Record<string, number>
    for (const r of h.pending)
      if (r.game === game) {
        row.games = (row.games || 0) + 1
        addMetrics(row, r, metrics)
      }
    return row
  })
  let seconds = 0,
    id = '',
    stop: (() => void) | undefined
  return {
    get seconds() {
      return seconds
    },
    get id() {
      return id
    },
    count(key: string) {
      return totals.value[key] || 0
    },
    start(saved?: { seconds?: number; id?: string }) {
      stop?.()
      id =
        typeof saved?.id === 'string' && saved.id.length && saved.id.length <= 100 ? saved.id : unique()
      const elapsed = saved?.seconds ?? 0
      seconds = Number.isSafeInteger(elapsed) && elapsed > 0 && elapsed < 1000000 ? elapsed : 0
      stop = clock.every(() => seconds++, 1000)
    },
    suspend() {
      stop?.()
      stop = undefined
    },
    resume() {
      if (id && !stop) stop = clock.every(() => seconds++, 1000)
    },
    stop() {
      stop?.()
      stop = undefined
      id = ''
    },
    finish(label: string, stats: Record<string, number> = {}) {
      if (!id || signal.aborted || child !== profile.id) return
      if (!label.trim() || label.length > 32) throw Error('对局名称须为 1–32 字符')
      validateMetrics(metrics, stats)
      stop?.()
      const h = read()
      if (!h.pending.some((r) => r.id === id)) {
        const record = {
          ...stats,
          id,
          game,
          mode: label,
          date: dateKey(),
          seconds: Math.max(1, seconds),
        }
        if (mode.value === 'guest') {
          const row = h.totals.find((r) => r.game === game) ?? { game, games: 0 }
          if (!row.games) h.totals.push(row)
          row.games++
          addMetrics(row, stats, metrics)
        } else h.pending.push(record)
        write(h)
      }
      id = ''
    },
  }
}
