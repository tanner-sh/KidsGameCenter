import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { readFileSync, unlinkSync } from 'node:fs'
import { hash, matches, one, all, run, token, password, setupFile, tx, snapshot } from './store.mjs'
const challenges = new Map(),
  attempts = new Map()
export function check(ok, message = '参数有误', status = 400) {
  if (!ok) throw Object.assign(Error(message), { status })
}
export function throttle(key, max = 8) {
  const now = Date.now()
  if (!attempts.has(key) || attempts.get(key).until < now)
    attempts.set(key, { until: now + 300000, n: 0 })
  check(++attempts.get(key).n <= max, '尝试过多，五分钟后重试', 429)
}
setInterval(() => {
  for (const m of [attempts, challenges]) for (const [k, v] of m) if (v.until < Date.now()) m.delete(k)
}, 60000).unref()
export function context(req, res) {
  const raw = req.headers.cookie || ''
  const read = (k) => hash(raw.match(new RegExp('(?:^|; *)' + k + '=([a-f0-9]+)'))?.[1] || '')
  const sid = read('parent'),
    did = read('player'),
    now = Date.now()
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host)
  const origin = (local ? 'http://' : 'https://') + req.headers.host
  check(!req.headers.origin || req.headers.origin === origin, '来源不匹配', 403)
  const cookie = (k, v, age = 2592000) =>
    res.setHeader(
      'Set-Cookie',
      k + '=' + v + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' + age + (local ? '' : '; Secure'),
    )
  const user = one(
    'SELECT u.id,u.name,u.role,s.locked,s.last,s.pin FROM sessions s JOIN users u ON u.id=s.user WHERE token=? AND expires>?',
    sid,
    now,
  )
  const device = one('SELECT * FROM devices WHERE token=? AND expires>?', did, now)
  const locked = !!user && (user.locked || now - user.last > 600000)
  return {
    sid,
    did,
    user,
    device,
    cookie,
    origin,
    now,
    locked,
    ip: req.headers['x-forwarded-for']?.split(',').at(-1)?.trim() || req.socket.remoteAddress,
  }
}
export async function auth(op, b, c) {
  const { user, sid, now, cookie, origin, ip, locked } = c
  function login(id) {
    const secret = token()
    run('DELETE FROM sessions WHERE token=?', sid)
    run('INSERT INTO sessions VALUES(?,?,?,NULL,0,?)', hash(secret), id, now + 2592000000, now)
    cookie('parent', secret)
    return { ok: true }
  }
  const initialized = !!one('SELECT id FROM users')
  if (op === 'status')
    return {
      initialized,
      logged: !!user && !locked,
      pin: !!user?.pin,
      bound: !!c.device || !!one('SELECT 1 FROM codes WHERE claim=? AND expires>?', c.did, now),
    }
  if (op === 'logout') {
    run('DELETE FROM sessions WHERE token=?', sid)
    cookie('parent', '', 0)
    return {}
  }
  if (op === 'lock') {
    run('UPDATE sessions SET locked=1 WHERE token=?', sid)
    return {}
  }
  if (op === 'unlock') {
    throttle('pin' + sid, 5)
    check(matches(b.pin, user?.pin), '本机 PIN 不正确', 401)
    run('UPDATE sessions SET locked=0,last=? WHERE token=?', now, sid)
    return {}
  }
  if (['setup', 'join', 'recover', 'login'].includes(op)) {
    throttle('login' + ip, 15)
    check(
      typeof b.name === 'string' && /^[\p{L}\p{N}_.-]{1,32}$/u.test(b.name),
      '请输入 1–32 个中文、字母、数字或 . _ -',
    )
    const u = one('SELECT * FROM users WHERE name=?', b.name)
    if (op === 'login') {
      check(matches(b.password, u?.password), '用户名或密码不正确', 401)
      return login(u.id)
    }
    check(
      typeof b.password === 'string' && b.password.length >= 10 && b.password.length <= 128,
      '密码需为 10–128 位',
    )
    const recovery = token().slice(0, 24)
    if (op === 'recover') {
      check(u && u.recovery === hash(String(b.code)), '恢复码无效')
      tx(() => {
        run(
          'UPDATE users SET password=?,recovery=? WHERE id=?',
          password(b.password),
          hash(recovery),
          u.id,
        )
        run('DELETE FROM sessions WHERE user=?', u.id)
        run('DELETE FROM credentials WHERE user=?', u.id)
      })
      return { ...login(u.id), recovery }
    }
    if (op === 'setup')
      check(!initialized && b.code === readFileSync(setupFile, 'utf8').trim(), '初始化码无效')
    else
      check(
        one(
          "SELECT 1 FROM codes WHERE kind='invite' AND code=? AND expires>?",
          hash(String(b.code)),
          now,
        ),
        '邀请已过期或无效',
      )
    check(!u, '用户名已存在')
    const id = token()
    tx(() => {
      run(
        'INSERT INTO users VALUES(?,?,?,?,?)',
        id,
        b.name,
        op === 'setup' ? 'admin' : 'parent',
        password(b.password),
        hash(recovery),
      )
      if (op === 'join') run('DELETE FROM codes WHERE code=?', hash(b.code))
    })
    if (op === 'setup') {
      unlinkSync(setupFile)
      snapshot(true)
    }
    return { ...login(id), recovery }
  }
  if (op === 'pass-options' || op === 'pass-verify') {
    throttle('pass' + ip, 30)
    const rpID = new URL(origin).hostname,
      register = b.register === true
    if (register) check(user && !locked, '请登录', 401)
    if (op === 'pass-options') {
      const options = register
        ? await generateRegistrationOptions({
            rpID,
            rpName: '森林游乐园',
            userID: new TextEncoder().encode(user.id),
            userName: user.name,
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          })
        : await generateAuthenticationOptions({ rpID, userVerification: 'required' })
      const id = token()
      challenges.set(id, {
        challenge: options.challenge,
        until: now + 120000,
        bind: register ? sid : null,
      })
      return { options, id }
    }
    const row = challenges.get(b.id)
    challenges.delete(b.id)
    check(row && row.until > now && row.bind === (register ? sid : null), '验证已过期')
    const args = {
      response: b.response,
      expectedChallenge: row.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    }
    if (register) {
      const result = await verifyRegistrationResponse(args)
      check(result.verified && one('SELECT 1 FROM sessions WHERE token=? AND locked=0', sid))
      const cred = result.registrationInfo.credential
      run(
        'INSERT INTO credentials VALUES(?,?,?,?)',
        cred.id,
        user.id,
        Buffer.from(cred.publicKey).toString('base64'),
        cred.counter,
      )
      return {}
    }
    const cred = one('SELECT * FROM credentials WHERE id=?', b.response.id)
    check(cred, '未登记通行密钥')
    const result = await verifyAuthenticationResponse({
      ...args,
      credential: {
        id: cred.id,
        publicKey: new Uint8Array(Buffer.from(cred.key, 'base64')),
        counter: cred.counter,
      },
    })
    check(
      result.verified &&
        run(
          'UPDATE credentials SET counter=? WHERE id=? AND counter=?',
          result.authenticationInfo.newCounter,
          cred.id,
          cred.counter,
        ).changes,
    )
    return login(cred.user)
  }
  check(user && !locked, '请登录家长账号', 401)
  run('UPDATE sessions SET last=? WHERE token=?', now, sid)
  if (op === 'pin') {
    check(/^\d{4}$/.test(b.pin))
    run('UPDATE sessions SET pin=? WHERE token=?', password(b.pin), sid)
    return {}
  }
  if (op === 'remove-pass') {
    run('DELETE FROM credentials WHERE user=?', user.id)
    return {}
  }
  if (op === 'invite') {
    check(user.role === 'admin', '仅管理员可操作', 403)
    const code = token().slice(0, 16)
    run("INSERT INTO codes(code,kind,expires) VALUES(?,'invite',?)", hash(code), now + 86400000)
    return { code }
  }
  if (op === 'remove-user') {
    check(user.role === 'admin' && b.id !== user.id, '仅管理员可操作', 403)
    tx(() => {
      run('DELETE FROM users WHERE id=?', b.id)
      run('DELETE FROM sessions WHERE user=?', b.id)
      run('DELETE FROM credentials WHERE user=?', b.id)
    })
    return {}
  }
}
