import { offlineDays, policies } from '../shared/offline.mjs'
import { byId, slots } from './catalog.mjs'
import { totals } from './rounds.mjs'
import { save } from './saves.mjs'
import { randomInt, randomUUID } from 'node:crypto'
import { all, one, run, hash, password, matches, tx, today, snapshot, backups } from './store.mjs'
import { check, throttle } from './auth.mjs'
import { game, num, text, profile, validate } from './profiles.mjs'
import { usage, stars, event } from './activity.mjs'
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
        'ludo_rooms',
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
      run(
        "DELETE FROM ludo_rooms WHERE EXISTS (SELECT 1 FROM json_each(payload,'$.members') WHERE json_extract(value,'$.child')=?)",
        id,
      )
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
