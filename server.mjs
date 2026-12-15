import { createServer } from 'node:http'
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  createReadStream,
  statSync,
} from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { createHmac, timingSafeEqual } from 'node:crypto'

const root = resolve('dist'),
  dir = process.env.DATA_DIR || 'data'
const secret = process.env.FAMILY_KEY || ''
const file = join(dir, 'family.json')
mkdirSync(dir, { recursive: true })
let db = existsSync(file)
  ? JSON.parse(readFileSync(file, 'utf8'))
  : { rev: 0, profiles: [], reports: {} }
const token = createHmac('sha256', secret).update('forest-session-v1').digest('hex')
const equal = (a, b) =>
  typeof a === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b))
const validId = (k) => /^[a-f0-9-]{36}$/.test(k)
function validateProfiles(rows) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 8) throw Error()
  return rows.map((p) => {
    if (
      !validId(p.id) ||
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      p.name.length > 32 ||
      !['fox', 'bear', 'bunny', 'cat', 'frog', 'chick', 'panda', 'pig'].includes(p.avatar)
    )
      throw Error()
    if (
      ![p.from, p.until].every((v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) ||
      typeof p.blocked !== 'boolean' ||
      ![1, 2].includes(p.level)
    )
      throw Error()
    if (
      ![p.minutes, p.weekend, p.session, p.rest, p.bonus].every(
        (n) => Number.isInteger(n) && n >= 0 && n <= 1440,
      )
    )
      throw Error()
    if (
      typeof p.bonusDay !== 'string' ||
      p.bonusDay.length > 12 ||
      !Array.isArray(p.hidden) ||
      !p.hidden.every((k) => /^[a-z-]{1,40}$/.test(k))
    )
      throw Error()
    if (
      !Array.isArray(p.words) ||
      p.words.length > 12 ||
      p.words.some((w) => typeof w !== 'string' || w.length > 16)
    )
      throw Error()
    return Object.fromEntries(
      'id name avatar from until blocked level minutes weekend session rest bonus bonusDay hidden words'
        .split(' ')
        .map((k) => [k, p[k]]),
    )
  })
}
function merge(reports, device, usage, profiles) {
  const prev = reports[device] || {}
  for (const [id, days] of Object.entries(usage)) {
    if (!profiles.some((p) => p.id === id)) continue
    const data = (prev[id] ??= {})
    for (const [date, values] of Object.entries(days)) {
      if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(date)) throw Error()
      const row = (data[date] ??= {})
      for (const [game, n] of Object.entries(values)) {
        if (!/^[a-z-]{1,40}$/.test(game) || !Number.isInteger(n) || n < 0 || n > 86400) throw Error()
        row[game] = Math.max(row[game] || 0, n)
      }
    }
    for (const k of Object.keys(data)) if (Date.parse(k) < Date.now() - 35 * 86400000) delete data[k]
  }
  reports[device] = prev
}
async function api(req, res, path) {
  const send = (code, data = {}) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  if (secret.length < 24) return send(503)
  if (req.method !== 'POST' || req.headers['x-forest'] !== '1') return send(403)
  const parts = []
  let length = 0
  for await (const buf of req) {
    length += buf.length
    if (length > 262144) return send(413)
    parts.push(buf)
  }
  const input = JSON.parse(Buffer.concat(parts).toString())
  if (path === '/api/pair') {
    if (!equal(input.key, secret)) return send(401)
    const secure = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host) ? '' : '; Secure'
    res.setHeader(
      'Set-Cookie',
      'forest=' + token + '; HttpOnly; SameSite=Strict; Path=/api; Max-Age=7776000' + secure,
    )
    return send(200, { rev: db.rev, profiles: db.profiles })
  }
  if (path === '/api/logout') {
    res.setHeader('Set-Cookie', 'forest=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0')
    return send(200)
  }
  if (
    path !== '/api/sync' ||
    !equal(req.headers.cookie?.match(/(?:^|; )forest=([a-f0-9]+)/)?.[1], token)
  )
    return send(401)
  if (!validId(input.device)) return send(400)
  const next = structuredClone(db)
  if (input.profiles) {
    if (input.rev !== db.rev) return send(409)
    next.profiles = validateProfiles(input.profiles)
    next.rev++
  }
  merge(next.reports, input.device, input.usage, next.profiles)
  const content = JSON.stringify(next)
  if (content !== JSON.stringify(db)) {
    writeFileSync(file + '.tmp', content, { mode: 0o600 })
    renameSync(file + '.tmp', file)
    db = next
  }
  const others = {}
  for (const [device, report] of Object.entries(db.reports)) {
    if (device === input.device) continue
    for (const [id, usage] of Object.entries(report))
      for (const [date, values] of Object.entries(usage)) {
        const row = ((others[id] ??= {})[date] ??= {})
        for (const [k, n] of Object.entries(values)) row[k] = (row[k] || 0) + n
      }
  }
  return send(200, { profiles: db.profiles, rev: db.rev, others })
}
const mime = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
}
createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  )
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path.startsWith('/api/')) return await api(req, res, path)
    const asset = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    if (!asset.startsWith(root + '/') || !existsSync(asset) || !statSync(asset).isFile()) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, {
      'Content-Type': mime[extname(asset)] || 'application/octet-stream',
      'Cache-Control': path.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
    })
    createReadStream(asset).pipe(res)
  } catch {
    res.writeHead(400)
    res.end()
  }
}).listen(Number(process.env.PORT || 8080), '0.0.0.0')
