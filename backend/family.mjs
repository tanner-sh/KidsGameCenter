import { offlineDays, policies } from '../shared/offline.mjs'
import { byId, slots, badges } from './catalog.mjs'
import { save } from './saves.mjs'
import { randomInt, randomUUID } from 'node:crypto'
import { all, one, run, hash, token, password, matches, tx, today, snapshot, backups } from './store.mjs'
import { check, throttle } from './auth.mjs'
const game = (x) => typeof x === 'string' && /^[a-z][a-z-]{0,39}$/.test(x) && x !== 'constructor'
const num = (x, max = 1440) => Number.isInteger(x) && x >= 0 && x <= max
const text = (s, n) => typeof s === 'string' && s.trim() && s.length <= n
const time = '(?:[01]\\d|2[0-3]):[0-5]\\d'
const interval = new RegExp('^' + time + '-' + time + '$')
function settings(source) {
  const { words, study, ...p } = source
  p.camera = p.camera !== false
  for (const key of ['known', 'hidden']) p[key] = (p[key] || []).filter((id) => byId.has(id))
  p.options = Object.fromEntries(Object.entries(p.options || {}).filter(([id]) => byId.has(id)))
  return p
}
const profile = (row) => ({
  ...settings(JSON.parse(row.settings)),
  id: row.id,
  rev: row.rev,
  archived: !!row.archived,
  protected: !!row.pattern,
})
const choices = () =>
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
function validate(input) {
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
          ['assist', 'competition', 'calm', 'fast', 'cameraMotion', 'slowmo'].every(
            (k) => x[k] === undefined || typeof x[k] === 'boolean',
          ) &&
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
  return Object.fromEntries(
    'name avatar age camera level minutes weekend session rest from until hidden known options denyNew week custom fun blocked bonus bonusDay'
      .split(' ')
      .map((k) => [k, p[k]]),
  )
}
const counters = [
  'seconds',
  'combo',
  'cuts',
  'recipes',
  'goals',
  'helps',
  'wins',
  'missions',
  'rolls',
  'hits',
  'pins',
  'strikes',
  'spares',
]
const totals = [
  'count(*) games',
  ...counters.map((k) => (k === 'combo' ? 'max' : 'sum') + '(' + k + ') ' + k),
].join(',')
function recordRounds(child, rounds) {
  check(Array.isArray(rounds) && rounds.length <= 40)
  for (const r of rounds) {
    const values = counters.map((key) => r[key] ?? 0)
    check(
      byId.has(r.game) &&
        text(r.id, 100) &&
        text(r.mode, 32) &&
        /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
        values.every((n) => num(n, 10000000)),
    )
    run(
      'INSERT OR IGNORE INTO rounds(child,id,date,game,mode,' +
        counters.join(',') +
        ') VALUES(?,?,?,?,?,' +
        values.map(() => '?').join(',') +
        ')',
      child,
      r.id,
      r.date,
      r.game,
      r.mode,
      ...values,
    )
  }
}
function usage(id, device, days, plays = {}) {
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
const stars = (id) =>
  one(
    "SELECT coalesce(sum(amount),0) n FROM events WHERE child=? AND kind IN ('star','buy','badge')",
    id,
  ).n
function event(id, kind, label, amount) {
  run(
    'INSERT INTO events(child,time,kind,label,amount) VALUES(?,?,?,?,?)',
    id,
    Date.now(),
    kind,
    label,
    amount,
  )
}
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
export function manage(op, b, c, push) {
  const { user, now } = c
  const admin = user.role === 'admin'
  const id = b.id || ''
  const row = one('SELECT * FROM children WHERE id=?', id)
  if (op === 'dashboard') {
    return {
      user: { name: user.name, role: user.role },
      pin: !!user.pin,
      pass: all('SELECT id FROM credentials WHERE user=?', user.id).length,
      children: all('SELECT * FROM children').map((r) => ({ ...profile(r), stars: stars(r.id) })),
      devices: all(
        'SELECT id,name,mode,child,active,last,game,paused,offline,expires FROM devices WHERE expires>?',
        now,
      ).map((d) => ({ ...d, offlineDays: offlineDays(d.mode, d.offline), offline: !!d.offline })),
      requests: all(
        "SELECT code,name,expires FROM codes WHERE kind='pair' AND claim IS NOT NULL AND expires>?",
        now,
      ),
      users: all('SELECT id,name,role FROM users'),
      shop: all('SELECT * FROM shop'),
      backups: admin ? backups() : [],
      audit: admin ? all('SELECT * FROM audit ORDER BY time DESC LIMIT 40') : [],
      rounds: all(
        'SELECT child,game,mode,' +
          totals +
          ' FROM rounds WHERE date BETWEEN ? AND ? GROUP BY child,game,mode',
        b.start || today(now - 29 * 86400000),
        b.end || today(),
      ),
      usage: all(
        'SELECT child,date,game,sum(seconds) seconds,sum(plays) plays FROM usage WHERE date>=? AND date<=? GROUP BY child,date,game',
        b.start || today(now - 29 * 86400000),
        b.end || today(),
      ),
      events: all(
        "SELECT * FROM events WHERE date(time/1000,'unixepoch','+8 hours') BETWEEN ? AND ? ORDER BY id DESC",
        b.start || today(now - 29 * 86400000),
        b.end || today(),
      ),
      progress: all(
        "SELECT child,slot,updated,CASE WHEN slot LIKE '%best' OR slot='skills' THEN value ELSE NULL END value FROM saves WHERE value IS NOT NULL",
      ),
    }
  }
  if (op === 'pair') {
    throttle('new-pair' + user.id, 20)
    const code = String(randomInt(100000, 1000000))
    run("INSERT INTO codes(code,kind,expires) VALUES(?,'pair',?)", hash(code), now + 300000)
    return { code }
  }
  if (op === 'backup' || op === 'delete' || op === 'clear-family') {
    check(admin, '仅管理员可操作', 403)
    if (op !== 'backup') {
      throttle('admin' + user.id, 5)
      check(matches(b.password, user.password), '管理员密码有误', 403)
    }
    snapshot(true)
  }
  const result = tx(() => {
    if (op === 'clear-family') {
      check(b.confirm === '清空家庭数据')
      for (const table of [
        'devices',
        'children',
        'usage',
        'rounds',
        'saves',
        'events',
        'shop',
        'codes',
        'sessions',
        'credentials',
        'audit',
      ])
        run('DELETE FROM ' + table)
      run("DELETE FROM users WHERE role!='admin'")
    } else if (op === 'approve' || op === 'device') {
      check(['single', 'shared', 'guest'].includes(b.mode) && text(b.name, 30))
      check(
        b.mode === 'shared' || one('SELECT 1 FROM children WHERE id=? AND archived=0', b.child),
        '请指定孩子',
      )
      const child = b.mode === 'shared' ? '' : b.child
      const expiry = now + (b.mode === 'guest' ? 3600000 : 31536000000)
      check(
        b.offlineDays === undefined || policies.some((p) => p.days === b.offlineDays),
        '离线时长无效',
      )
      const offline = offlineDays(b.mode, b.offlineDays, b.offline)
      if (op === 'approve') {
        const code = one(
          "SELECT * FROM codes WHERE code=? AND kind='pair' AND expires>? AND claim IS NOT NULL",
          b.code,
          now,
        )
        check(code, '配对申请已过期')
        run(
          'INSERT INTO devices VALUES(?,?,?,?,?,?,?,?,?,?,?)',
          randomUUID(),
          code.claim,
          b.name,
          b.mode,
          child,
          child,
          expiry,
          0,
          '',
          0,
          offline,
        )
        run('DELETE FROM codes WHERE code=?', b.code)
      } else
        run(
          "UPDATE devices SET name=?,mode=?,child=?,active=?,offline=?,expires=?,game='' WHERE id=?",
          b.name,
          b.mode,
          child,
          child,
          offline,
          expiry,
          id,
        )
    } else if (op === 'reject') run('DELETE FROM codes WHERE code=?', b.code)
    else if (op === 'revoke') run('DELETE FROM devices WHERE id=?', id)
    else if (op === 'pause-device') run('UPDATE devices SET paused=? WHERE id=?', +!!b.paused, id)
    else if (op === 'child' || op === 'import') {
      if (row) check(b.rev === row.rev, '档案已变化，请重新打开后编辑', 409)
      else check(!id, '档案已删除')
      const p = validate(b.profile)
      const key = id || randomUUID()
      let pattern = row?.pattern || null
      if (b.pattern !== undefined) {
        check(!b.pattern || /^[1-6]{4}$/.test(b.pattern), '请选择四个图案')
        pattern = b.pattern ? password(b.pattern) : null
      }
      if (row)
        run(
          'UPDATE children SET settings=?,pattern=?,rev=rev+1 WHERE id=?',
          JSON.stringify(p),
          pattern,
          id,
        )
      else
        run('INSERT INTO children(id,settings,pattern) VALUES(?,?,?)', key, JSON.stringify(p), pattern)
      if (op === 'import') {
        check(text(b.source, 128))
        usage(key, b.source, b.usage || {})
        for (const s of b.saves || []) save(key, { ...s, rev: 0 })
      }
      return { id: key }
    } else if (op === 'pause-all' || op === 'pause' || op === 'bonus') {
      const list = op === 'pause-all' ? all('SELECT * FROM children WHERE archived=0') : [row]
      for (const r of list) {
        check(r)
        const p = JSON.parse(r.settings)
        if (op === 'bonus') {
          check([5, 10, 15].includes(b.amount))
          p.bonus = (p.bonusDay === today().split('-').map(Number).join('-') ? p.bonus : 0) + b.amount
          p.bonusDay = today().split('-').map(Number).join('-')
          event(r.id, 'bonus', user.name, b.amount)
        } else p.blocked = !!b.paused
        run('UPDATE children SET settings=?,rev=rev+1 WHERE id=?', JSON.stringify(p), r.id)
      }
    } else if (op === 'archive')
      run('UPDATE children SET archived=?,rev=rev+1 WHERE id=?', +!!b.archived, id)
    else if (op === 'delete') {
      check(row?.archived, '请先归档并验证管理员密码')
      for (const t of ['usage', 'rounds', 'events', 'saves', 'devices'])
        run('DELETE FROM ' + t + ' WHERE child=?', id)
      run('DELETE FROM children WHERE id=?', id)
    } else if (op === 'reset') {
      check(row && game(b.game))
      check(byId.has(b.game))
      for (const [slot, info] of slots) {
        if (info.game.id !== b.game) continue
        const rev = one('SELECT rev FROM saves WHERE child=? AND slot=?', id, slot)?.rev || 0
        save(id, { slot, value: null, rev })
      }
    } else if (op === 'stars') {
      check(row && num(b.amount, 100) && b.amount > 0)
      event(id, 'star', user.name, b.amount)
    } else if (op === 'shop') {
      check(text(b.name, 32) && num(b.cost, 999) && b.cost)
      run('INSERT INTO shop VALUES(?,?,?)', randomUUID(), b.name, b.cost)
    } else if (op === 'remove-item') run('DELETE FROM shop WHERE id=?', id)
    else if (op !== 'backup') check(false, '操作不存在', 404)
  })
  run('INSERT INTO audit VALUES(?,?,?)', now, user.name, op)
  push('all')
  return result || {}
}
