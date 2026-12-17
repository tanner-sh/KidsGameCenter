import { byId, counters } from './catalog.mjs'
import { all, run, tx } from './store.mjs'
import { check } from './auth.mjs'

// Metric names and aggregations come exclusively from validated build-time manifests.
// Existing columns and historical data stay intact when a game is removed.
const keys = [...counters.keys()]
tx(() => {
  const columns = new Set(all('PRAGMA table_info(rounds)').map((c) => c.name))
  for (const key of keys)
    if (!columns.has(key)) run(`ALTER TABLE rounds ADD COLUMN "${key}" INTEGER DEFAULT 0`)
})
export const totals = [
  'count(*) games',
  ...keys.map((key) => `${counters.get(key)}("${key}") AS "${key}"`),
].join(',')

const insert = `INSERT OR IGNORE INTO rounds(child,id,date,game,mode,${keys.map((k) => '"' + k + '"').join(',')})
 VALUES(?,?,?,?,?,${keys.map(() => '?').join(',')})`

export function recordRounds(child, rounds) {
  check(Array.isArray(rounds) && rounds.length <= 40)
  for (const r of rounds) {
    const game = byId.get(r?.game)
    check(
      game &&
        typeof r.id === 'string' &&
        r.id.trim() &&
        r.id.length <= 100 &&
        typeof r.mode === 'string' &&
        r.mode.trim() &&
        r.mode.length <= 32 &&
        /^\d{4}-\d{2}-\d{2}$/.test(r.date),
    )
    const allowed = new Set(['seconds', ...game.metrics.map((m) => m.key)])
    const values = keys.map((k) => (allowed.has(k) ? (r[k] ?? 0) : 0))
    check(values.every((n) => Number.isInteger(n) && n >= 0 && n <= 10000000))
    run(insert, child, r.id, r.date, r.game, r.mode, ...values)
  }
}
