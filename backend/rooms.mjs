import { randomInt } from 'node:crypto'
import { one, run, tx } from './store.mjs'
import { check } from './auth.mjs'

const ttl = 30 * 60 * 1000
const purge = () => run('DELETE FROM ludo_rooms WHERE updated <= ?', Date.now() - ttl)
purge()
setInterval(purge, 60000).unref()

function reserve() {
  purge()
  check(one('SELECT count(*) n FROM ludo_rooms').n < 100, '房间过多，请稍后再试', 503)
  for (let i = 0; i < 40; i++) {
    const code = String(randomInt(1000, 10000))
    if (!one('SELECT 1 FROM ludo_rooms WHERE code=?', code)) return { code }
  }
  check(false, '房间已满，请稍后再试', 503)
}
function load(code, now) {
  check(/^\d{4}$/.test(code), '请输入 4 位房间号')
  const row = one('SELECT payload FROM ludo_rooms WHERE code=? AND updated>?', code, now - ttl)
  check(row, '房间不存在或已结束', 404)
  return JSON.parse(row.payload)
}

// Sequence check, move and snapshot share one transaction. Notify peers only after COMMIT.
export function changeRoom(body, push, apply) {
  let changed
  const response = tx(() => {
    const now = Date.now()
    const room = body?.action === 'create' ? reserve() : load(String(body?.code ?? '').trim(), now)
    const seq = room.seq
    const result = apply(room, now)
    if (!room.members.some((m) => !m.ai)) {
      run('DELETE FROM ludo_rooms WHERE code=?', room.code)
      return result
    }
    // Persist every move. Coalesce heartbeats independently for each seat.
    if (
      seq !== room.seq ||
      room.members.some((m) => !m.ai && m.last === now && now - (m.savedAt ?? 0) >= 5000)
    ) {
      for (const member of room.members) if (!member.ai) member.savedAt = member.last
      run(
        'INSERT OR REPLACE INTO ludo_rooms(code,updated,payload) VALUES(?,?,?)',
        room.code,
        now,
        JSON.stringify(room),
      )
      if (seq !== undefined && seq !== room.seq) changed = room.code
    }
    return result
  })
  if (changed) push('ludo:' + changed)
  return response
}
