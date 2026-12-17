import { byId } from './catalog.mjs'
import { check } from './auth.mjs'
import { all, one, today } from './store.mjs'
export const game = (x) => typeof x === 'string' && /^[a-z][a-z-]{0,39}$/.test(x) && x !== 'constructor'
export const num = (x, max = 1440) => Number.isInteger(x) && x >= 0 && x <= max
export const text = (s, n) => typeof s === 'string' && s.trim() && s.length <= n
const time = '(?:[01]\\d|2[0-3]):[0-5]\\d'
const interval = new RegExp('^' + time + '-' + time + '$')
function settings(source) {
  const { words, study, ...p } = source
  p.camera = p.camera !== false
  for (const key of ['known', 'hidden']) p[key] = (p[key] || []).filter((id) => byId.has(id))
  p.options = Object.fromEntries(Object.entries(p.options || {}).filter(([id]) => byId.has(id)))
  return p
}
export const profile = (row) => ({
  ...settings(JSON.parse(row.settings)),
  id: row.id,
  rev: row.rev,
  archived: !!row.archived,
  protected: !!row.pattern,
})
export const choices = () =>
  all('SELECT * FROM children WHERE archived=0').map((r) => {
    const {
      name,
      id,
      avatar,
      protected: p,
      week,
      custom,
      minutes,
      weekend,
      bonusDay,
      bonus,
    } = profile(r)
    const date = today()
    const weekday = new Date(date).getUTCDay()
    const used = one('SELECT coalesce(sum(seconds),0) n FROM usage WHERE child=? AND date=?', id, date).n
    const daily =
      (custom ? week[weekday].minutes : weekday % 6 === 0 ? weekend : minutes) +
      (bonusDay === date.split('-').map(Number).join('-') ? bonus : 0)
    return { id, name, avatar, protected: p, left: Math.max(0, daily - Math.floor(used / 60)) }
  })
export function validate(input) {
  const p = settings(input)
  check(
    text(p.name, 16) &&
      ['fox', 'bear', 'bunny', 'cat', 'frog', 'chick', 'panda', 'pig'].includes(p.avatar),
    '请填写昵称并选择头像',
  )
  check(
    [p.minutes, p.weekend, p.rest, p.session, p.fun].every((n) => num(n)) && [1, 2].includes(p.level),
    '请检查时间与难度',
  )
  check(
    [p.hidden, p.known].every((a) => a.every(game)) &&
      Object.entries(p.options).every(
        ([id, x]) =>
          game(id) &&
          x &&
          typeof x === 'object' &&
          !Array.isArray(x) &&
          byId
            .get(id)
            .settings.every(({ key }) => x[key] === undefined || typeof x[key] === 'boolean') &&
          num(x.minutes) &&
          (x.level === 0 || byId.get(id)?.difficulty.includes(x.level)),
      ),
    '游戏设置有误',
  )
  check(
    p.week.length === 7 &&
      p.week.every(
        (d) => num(d.minutes) && d.windows.length <= 8 && d.windows.every((w) => interval.test(w)),
      ),
    '请检查每周时段',
  )
  check(interval.test(p.from + '-' + p.until), '请检查开放时段')
  // Only persist declared options. Older clients may still send settings for retired modes.
  for (const [id, x] of Object.entries(p.options)) {
    p.options[id] = {
      minutes: x.minutes,
      level: x.level,
      ...Object.fromEntries(
        byId
          .get(id)
          .settings.filter((s) => x[s.key] !== undefined)
          .map((s) => [s.key, x[s.key]]),
      ),
    }
  }
  return Object.fromEntries(
    'name avatar age camera level minutes weekend session rest from until hidden known options denyNew week custom fun blocked bonus bonusDay'
      .split(' ')
      .map((k) => [k, p[k]]),
  )
}
