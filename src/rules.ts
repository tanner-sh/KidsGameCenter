export function rules() {
  return {
    weekend: 45,
    session: 15,
    rest: 10,
    from: '00:00',
    until: '00:00',
    bonusDay: '',
    bonus: 0,
    spent: 0,
    last: 0,
    breakUntil: 0,
    blocked: false,
  }
}
export function limits(
  p: ReturnType<typeof rules> & {
    minutes: number
    custom?: boolean
    week?: { minutes: number; windows: string[] }[]
  },
  used: number,
  now: number,
  key: string,
) {
  const d = new Date(now),
    time = d.toTimeString().slice(0, 5)
  const plan = p.custom ? p.week?.[d.getDay()] : undefined
  const allowed = plan
    ? plan.windows.some((w) => {
        const [a, b] = w.split('-')
        return a === b || (a < b ? time >= a && time < b : time >= a || time < b)
      })
    : p.from === p.until ||
      (p.from < p.until ? time >= p.from && time < p.until : time >= p.from || time < p.until)
  const daily =
    (plan?.minutes ?? (d.getDay() % 6 === 0 ? p.weekend : p.minutes)) +
    (p.bonusDay === key ? p.bonus : 0)
  const left = Math.max(0, daily * 60 - used)
  const wait = Math.max(0, Math.ceil((p.breakUntil - now) / 1000))
  const reason = p.blocked
    ? '家长暂停了游戏'
    : !allowed
      ? '现在不是游戏时间'
      : !left
        ? '今天的游戏时间用完啦'
        : wait
          ? '再休息 ' + Math.ceil(wait / 60) + ' 分钟'
          : ''
  return { left, reason, wait }
}
export function tick(p: ReturnType<typeof rules>, now: number) {
  if (now - p.last >= p.rest * 60000) p.spent = 0
  p.last = now
  p.spent++
  if (p.session && p.spent >= p.session * 60) {
    p.breakUntil = now + p.rest * 60000
    p.spent = 0
  }
}
