import { DatabaseSync } from 'node:sqlite'
import {
  mkdirSync,
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  renameSync,
  chmodSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto'

process.umask(0o077)
export const dir = resolve(process.env.DATA_DIR || 'data')
mkdirSync(dir, { recursive: true })
export const db = new DatabaseSync(dir + '/family.sqlite')
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT UNIQUE,role TEXT,password TEXT,recovery TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user TEXT,expires INTEGER,pin TEXT,locked INTEGER,last INTEGER);
CREATE TABLE IF NOT EXISTS credentials(id TEXT PRIMARY KEY,user TEXT,key TEXT,counter INTEGER);
CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY,kind TEXT,expires INTEGER,claim TEXT,name TEXT);
CREATE TABLE IF NOT EXISTS children(id TEXT PRIMARY KEY,settings TEXT,pattern TEXT,archived INTEGER DEFAULT 0,rev INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,token TEXT UNIQUE,name TEXT,mode TEXT,child TEXT,active TEXT,expires INTEGER,last INTEGER,game TEXT,paused INTEGER,offline INTEGER);
CREATE TABLE IF NOT EXISTS usage(child TEXT,device TEXT,date TEXT,game TEXT,seconds INTEGER,plays INTEGER,PRIMARY KEY(child,device,date,game));
CREATE TABLE IF NOT EXISTS rounds(child TEXT, id TEXT, date TEXT, game TEXT, mode TEXT, seconds INTEGER, combo INTEGER, cuts INTEGER, recipes INTEGER, goals INTEGER, helps INTEGER, wins INTEGER, missions INTEGER, rolls INTEGER, hits INTEGER, pins INTEGER, strikes INTEGER, spares INTEGER, PRIMARY KEY(child,id));
CREATE INDEX IF NOT EXISTS rounds_date ON rounds(date,child);
CREATE TABLE IF NOT EXISTS saves(child TEXT,slot TEXT,value TEXT,rev INTEGER,updated INTEGER,PRIMARY KEY(child,slot));
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,child TEXT,time INTEGER,kind TEXT,label TEXT,amount INTEGER);
CREATE TABLE IF NOT EXISTS audit(time INTEGER,actor TEXT,action TEXT);
CREATE TABLE IF NOT EXISTS shop(id TEXT PRIMARY KEY,name TEXT,cost INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
`)
export const run = (q, ...a) => db.prepare(q).run(...a)
export const one = (q, ...a) => db.prepare(q).get(...a)
export const all = (q, ...a) => db.prepare(q).all(...a)
export const token = () => randomBytes(24).toString('hex')
export const hash = (s) => createHash('sha256').update(s).digest('hex')
export function password(s, salt = token()) {
  return (
    salt +
    ':' +
    scryptSync(s, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }).toString('hex')
  )
}
export function matches(s, encoded) {
  if (!encoded || typeof s !== 'string' || s.length > 256) return false
  return timingSafeEqual(Buffer.from(password(s, encoded.split(':')[0])), Buffer.from(encoded))
}
export const today = (t = Date.now()) => new Date(t + 8 * 3600000).toISOString().slice(0, 10)
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export const setupFile = dir + '/setup-code.txt'
if (!one('SELECT id FROM users') && !existsSync(setupFile))
  writeFileSync(setupFile, token().slice(0, 24))
if (process.argv[2] === 'recover') {
  const recovery = token().slice(0, 24)
  const updated = run('UPDATE users SET recovery=? WHERE role=?', hash(recovery), 'admin')
  if (!updated.changes) throw Error('请先初始化')
  writeFileSync(dir + '/recovery-code.txt', recovery)
  console.log('临时恢复码已写入数据目录 recovery-code.txt')
  process.exit(0)
}
if (existsSync(dir + '/family.json') && !one("SELECT 1 FROM settings WHERE key='legacy'")) {
  const data = JSON.parse(readFileSync(dir + '/family.json', 'utf8'))
  tx(() => {
    for (const p of data.profiles)
      run('INSERT OR IGNORE INTO children(id,settings) VALUES(?,?)', p.id, JSON.stringify(p))
    for (const [device, rows] of Object.entries(data.reports))
      for (const [child, days] of Object.entries(rows))
        for (const [date, games] of Object.entries(days))
          for (const [game, n] of Object.entries(games))
            run(
              'INSERT OR IGNORE INTO usage VALUES(?,?,?,?,?,0)',
              child,
              device,
              date
                .split('-')
                .map((x) => x.padStart(2, '0'))
                .join('-'),
              game,
              n,
            )
    run("INSERT INTO settings VALUES('legacy','1')")
  })
}
const folder = dir + '/backups'
mkdirSync(folder, { recursive: true })
export function backups() {
  return readdirSync(folder)
    .filter((s) => /^\d{4}-\d\d-\d\d.sqlite$/.test(s))
    .sort()
    .reverse()
}
export function snapshot(force = false) {
  const path = folder + '/' + today() + '.sqlite'
  if (!force && existsSync(path)) return
  const tmp = path + '.' + token()
  run('VACUUM INTO ?', tmp)
  chmodSync(tmp, 0o600)
  renameSync(tmp, path)
  for (const name of backups().slice(30)) unlinkSync(folder + '/' + name)
}
export function maintain() {
  const now = Date.now()
  run('DELETE FROM codes WHERE expires<?', now)
  run('DELETE FROM sessions WHERE expires<?', now)
  run('DELETE FROM devices WHERE expires<?', now)
  if (one('SELECT id FROM users')) snapshot()
}
