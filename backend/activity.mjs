import { one, run } from './store.mjs'
import { check } from './auth.mjs'
import { game, num } from './profiles.mjs'
export function usage(id, device, days, plays = {}) {
  for (const [date, values] of Object.entries(days)) {
    check(/^\d{4}-\d{1,2}-\d{1,2}$/.test(date))
    for (const [g, n] of Object.entries(values)) {
      const count = plays[date]?.[g] || 0
      check(game(g) && num(n, 86400) && num(count, 86400))
      run(
        `INSERT INTO usage VALUES(?,?,?,?,?,?) ON CONFLICT(child,device,date,game) DO UPDATE SET seconds=max(seconds,excluded.seconds),plays=max(plays,excluded.plays) WHERE seconds<excluded.seconds OR plays<excluded.plays`,
        id,
        device,
        date
          .split('-')
          .map((x) => x.padStart(2, '0'))
          .join('-'),
        g,
        n,
        count,
      )
    }
  }
}
export const stars = (id) =>
  one(
    "SELECT coalesce(sum(amount),0) n FROM events WHERE child=? AND kind IN ('star','buy','badge')",
    id,
  ).n
export function event(id, kind, label, amount) {
  run(
    'INSERT INTO events(child,time,kind,label,amount) VALUES(?,?,?,?,?)',
    id,
    Date.now(),
    kind,
    label,
    amount,
  )
}
