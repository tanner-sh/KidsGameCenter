import { slots, badges } from './catalog.mjs'
import { check } from './auth.mjs'
import { one, run } from './store.mjs'
const num = (n, max) => Number.isInteger(n) && n >= 0 && n <= max
const game = (x) => typeof x === 'string' && /^[a-z][a-z-]{0,39}$/.test(x) && x !== 'constructor'
export function save(id, s) {
  const info = slots.get(s.slot)
  check(!!info || s.slot === 'prefs' || s.slot === 'skills')
  check(num(s.rev, Number.MAX_SAFE_INTEGER))
  const prev = one('SELECT * FROM saves WHERE child=? AND slot=?', id, s.slot)
  if (s.slot === 'skills' && prev?.value && s.value !== null) {
    const incoming = JSON.parse(s.value)
    check(Array.isArray(incoming))
    s.value = JSON.stringify([...new Set([...JSON.parse(prev.value), ...incoming])])
    if (s.value === prev.value) return
    s.rev = prev.rev
  }
  if ((prev?.rev || 0) !== s.rev) {
    if (!prev?.value || info?.type !== 'max' || Number(s.value) <= Number(prev.value)) return
    s.rev = prev.rev
  }
  if (s.value !== null) {
    check(typeof s.value === 'string' && s.value.length <= 2000000)
    const value = JSON.parse(s.value)
    if (info?.type === 'max') {
      check(num(value, 100000))
      if (Number(prev?.value) >= value) return
      run(
        'INSERT INTO events(child,time,kind,label,amount) VALUES(?,?,?,?,?)',
        id,
        Date.now(),
        'score',
        info.game.name,
        value,
      )
    } else if (s.slot === 'prefs')
      check([value.favorites, value.recent].every((a) => Array.isArray(a) && a.every(game)))
    else if (s.slot === 'skills') check(Array.isArray(value) && value.every((k) => badges.has(k)))
    else if (info.type === 'blocks')
      check(
        Array.isArray(value) &&
          value.length === 25 &&
          value.every(
            (a) => Array.isArray(a) && a.length <= 100 && a.every((k) => typeof k === 'string'),
          ),
      )
    else if (info.type === 'draw')
      check(
        Array.isArray(value) &&
          value.every(
            (l) =>
              typeof l.color === 'string' &&
              Array.isArray(l.points) &&
              l.points.length &&
              l.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)),
          ),
      )
    else if (info.type === 'puzzle')
      check(Array.isArray(value.pieces) && value.pieces.every((n) => num(n, 5)) && num(value.kind, 7))
    else if (info.type === 'memory')
      check(
        Array.isArray(value.deck) && Array.isArray(value.done) && value.done.every((n) => num(n, 20)),
      )
  }
  run('INSERT OR REPLACE INTO saves VALUES(?,?,?,?,?)', id, s.slot, s.value, s.rev + 1, Date.now())
}
