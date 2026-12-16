import { slots, badges } from './catalog.mjs'
import { check } from './auth.mjs'
import { one, run } from './store.mjs'
const num = (n, max) => Number.isInteger(n) && n >= 0 && n <= max
export function save(id, s) {
  const info = slots.get(s.slot)
  check(!!info || s.slot === 'skills')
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
      check(num(value, 10000000))
      if (Number(prev?.value) >= value) return
      if (s.slot.endsWith('-best'))
        run(
          'INSERT INTO events(child,time,kind,label,amount) VALUES(?,?,?,?,?)',
          id,
          Date.now(),
          'score',
          info.game.name,
          value,
        )
    } else if (s.slot === 'skills')
      check(
        Array.isArray(value) &&
          value.every((k) => badges.has(k) || JSON.parse(prev?.value || '[]').includes(k)),
      )
  }
  run('INSERT OR REPLACE INTO saves VALUES(?,?,?,?,?)', id, s.slot, s.value, s.rev + 1, Date.now())
}
