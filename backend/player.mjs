import { offlineDays } from '../shared/offline.mjs'
import { byId, slots, badges } from './catalog.mjs'
import { recordRounds, totals } from './rounds.mjs'
import { save } from './saves.mjs'
import { all, one, run, hash, token, matches, tx, today } from './store.mjs'
import { check, throttle } from './auth.mjs'
import { game, text, profile, choices } from './profiles.mjs'
import { usage, stars, event } from './activity.mjs'
export function player(op, b, c, push) {
  const { device: d, now, did, ip, cookie } = c
  // Entering the game page must also lock any parent session in this browser.
  if (op === 'list' && c.user && !c.locked) run('UPDATE sessions SET locked=1 WHERE token=?', c.sid)
  if (op === 'claim') {
    check(!d, '请先解除这台设备的原绑定')
    throttle('pair' + ip)
    check(text(b.name, 30) && /^\d{6}$/.test(b.code), '请输入设备名称和六位配对码')
    const secret = token()
    check(
      run(
        "UPDATE codes SET claim=?,name=? WHERE code=? AND kind='pair' AND claim IS NULL AND expires>?",
        hash(secret),
        b.name,
        hash(b.code),
        now,
      ).changes,
      '配对码过期或已使用',
    )
    cookie('player', secret, 31536000)
    push('parent')
    return {}
  }
  if (op === 'leave') {
    run('DELETE FROM devices WHERE token=?', did)
    cookie('player', '', 0)
    push('parent')
    return {}
  }
  if (!d)
    return {
      state: one('SELECT 1 FROM codes WHERE claim=? AND expires>?', did, now) ? 'pending' : 'unbound',
    }
  if (d.paused) {
    if (now - d.last > 4000) run("UPDATE devices SET last=?,game='' WHERE id=?", now, d.id)
    return { state: 'paused' }
  }
  const rows = d.mode === 'shared' ? choices() : []
  if (op === 'choose') {
    check(d.mode === 'shared' && rows.some((x) => x.id === b.id))
    const pattern = one('SELECT pattern FROM children WHERE id=?', b.id).pattern
    if (pattern) {
      throttle('pattern' + did, 12)
      check(matches(b.pattern, pattern), '图案不正确')
    }
    run('UPDATE devices SET active=? WHERE id=?', b.id, d.id)
    d.active = b.id
  }
  if (d.mode === 'shared' && now - d.last > 4000) run('UPDATE devices SET last=? WHERE id=?', now, d.id)
  if (op === 'list' && d.mode === 'shared') {
    run("UPDATE devices SET active='',game='' WHERE id=?", d.id)
    d.active = ''
  }
  const base = {
    mode: d.mode,
    device: d.id,
    choices: d.mode === 'shared' ? rows : [],
    offline: !!offlineDays(d.mode, d.offline),
    offlineDays: offlineDays(d.mode, d.offline),
  }
  if (d.mode === 'guest') {
    check(op !== 'buy', '访客无法兑换', 403)
    const template = one('SELECT * FROM children WHERE id=? AND archived=0', d.child)
    if (!template) return { state: 'paused' }
    const p = profile(template)
    if (now - d.last > 4000 || d.game !== b.game)
      run('UPDATE devices SET last=?,game=? WHERE id=?', now, game(b.game) ? b.game : '', d.id)
    return {
      ...base,
      state: 'ready',
      profile: {
        ...p,
        name: '小客人',
        avatar: 'chick',
        id: d.id,

        bonus: 0,
      },
      others: {},
      stars: 0,
      badges: [],
      shop: [],
      saves: [],
    }
  }
  const id = d.mode === 'shared' ? d.active : d.child
  const child = one('SELECT * FROM children WHERE id=? AND archived=0', id)
  if (!child || (op === 'list' && d.mode === 'shared'))
    return { ...base, state: d.mode === 'shared' ? 'select' : 'paused' }
  if (op === 'control') return { ...base, state: 'ready', profile: profile(child) }
  if (op === 'buy') {
    throttle('purchase' + did, 20)
    const item = one('SELECT * FROM shop WHERE id=?', b.item)
    check(b.id === id && item && stars(id) >= item.cost, '星星还不够')
    event(id, 'buy', item.name, -item.cost)
    push('parent')
  }
  const gameId = game(b.game) ? b.game : ''
  if (op === 'play' && b.id === id) {
    check(
      Object.keys(b.usage || {}).length <= 40 &&
        Object.keys(b.usage || {}).every(
          (k) => Object.keys(b.usage[k]).length <= Math.max(100, byId.size),
        ) &&
        (b.saves || []).length <= 20,
    )
    tx(() => {
      recordRounds(id, b.rounds || [])
      usage(id, d.id, b.usage || {}, b.plays)
      for (const s of b.saves || []) save(id, s)
      const skills = one("SELECT value FROM saves WHERE child=? AND slot='skills'", id)
      for (const label of JSON.parse(skills?.value || '[]'))
        if (!one("SELECT 1 FROM events WHERE child=? AND kind='badge' AND label=?", id, label))
          event(id, 'badge', label, 1)
    })
  }
  if (now - d.last > 4000 || d.game !== gameId) {
    run('UPDATE devices SET last=?,game=? WHERE id=?', now, gameId, d.id)
    if (d.game !== gameId || now - d.last > 15000) push('parent')
  }
  const others = {}
  for (const r of all(
    'SELECT date,game,sum(seconds) n FROM usage WHERE child=? AND device<>? AND date>=? GROUP BY date,game',
    id,
    d.id,
    today(now - 35 * 86400000),
  )) {
    const key = r.date.split('-').map(Number).join('-')
    ;(others[key] ??= {})[r.game] = r.n
  }
  const own = all(
    'SELECT date,game,seconds,plays FROM usage WHERE child=? AND device=? AND date>=?',
    id,
    d.id,
    today(now - 35 * 86400000),
  )
  return {
    ...base,
    state: 'ready',
    own,
    growth: all('SELECT game,' + totals + ' FROM rounds WHERE child=? GROUP BY game', id),
    receivedRounds: op === 'play' && b.id === id ? (b.rounds || []).map((r) => r.id) : [],
    profile: profile(child),
    others,
    stars: stars(id),
    badges: all("SELECT label FROM events WHERE child=? AND kind='badge'", id)
      .map((r) => r.label)
      .filter((k) => badges.has(k)),
    shop: all('SELECT * FROM shop'),

    saves: all('SELECT slot,rev FROM saves WHERE child=?', id)
      .filter((s) => slots.has(s.slot) || s.slot === 'skills')
      .filter((s) => b.id !== id || b.revs?.[s.slot] !== s.rev)
      .map((s) => {
        const row = one('SELECT * FROM saves WHERE child=? AND slot=?', id, s.slot)
        if (row.slot === 'skills' && row.value)
          row.value = JSON.stringify(JSON.parse(row.value).filter((k) => badges.has(k)))
        return row
      }),
  }
}
