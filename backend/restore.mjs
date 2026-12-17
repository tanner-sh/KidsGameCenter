// Run only with the application stopped. Keep a rollback copy and invalidate restored sessions.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, copyFileSync, renameSync, chmodSync } from 'node:fs'
import { resolve } from 'node:path'
const date = process.argv[2]
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || process.argv[3] !== '--stopped')
  throw Error('请停服，然后指定备份日期 YYYY-MM-DD --stopped')
const root = resolve(process.env.DATA_DIR || 'data')
const target = root + '/family.sqlite'
const tmp = target + '.restore-' + Date.now()
copyFileSync(root + '/backups/' + date + '.sqlite', tmp)
chmodSync(tmp, 0o600)
const backup = new DatabaseSync(tmp)
if (
  backup.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
  !backup.prepare("SELECT id FROM users WHERE role='admin'").get()
)
  throw Error('备份不可用')
backup.exec('DELETE FROM sessions; DELETE FROM codes; DELETE FROM devices;')
// Rooms are bound to the old devices. Snapshots predating room persistence have no such table.
if (backup.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ludo_rooms'").get())
  backup.exec('DELETE FROM ludo_rooms')
backup.close()
const rollback = target + '.prior-' + Date.now()
if (existsSync(target)) {
  const current = new DatabaseSync(target)
  if (current.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy) throw Error('请停止运行中的服务')
  current.close()
  copyFileSync(target, rollback)
}
renameSync(tmp, target)
console.log('已恢复。请重新登录并绑定设备。原数据库保留在', rollback)
