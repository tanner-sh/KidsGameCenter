import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { request } from 'playwright'
import { fixture } from './fixture.mjs'

test('room seats, state, turn and idempotency survive process loss; leave and TTL clear them', async (t) => {
  const f = await fixture()
  t.after(() => f.server.kill())
  const client = async () => {
    const api = await request.newContext()
    t.after(() => api.dispose())
    return { request: api }
  }
  const parent = await client(),
    a = await client(),
    b = await client(),
    other = await client()
  await f.post(parent, 'setup', { name: 'admin', password: f.password, code: f.code })
  const profile = {
    name: '星星',
    avatar: 'fox',
    minutes: 30,
    weekend: 45,
    session: 15,
    rest: 10,
    fun: 0,
    level: 1,
    from: '00:00',
    until: '00:00',
    week: Array.from({ length: 7 }, () => ({ minutes: 30, windows: [] })),
  }
  const { id } = await f.post(parent, 'child', { profile })
  for (const client of [a, b, other]) await f.pair(parent, client, id)
  const { code } = await f.post(a, 'ludo', { action: 'create', mode: 'coop', size: 1 })
  const op = (p, action, extra = {}, status = 200) =>
    f.post(p, 'ludo', { action, code, ...extra }, status)
  await op(b, 'join')
  await f.restart()
  assert.equal((await op(b, 'state')).status, 'waiting')
  const start = await op(a, 'start')
  const turn = { seq: start.seq, roundId: start.roundId }
  const view = await op(a, 'roll', turn)
  await f.restart()
  assert.deepEqual(await op(a, 'state'), view)
  assert.deepEqual((await op(b, 'state')).mySeats, [1])
  await op(other, 'state', {}, 403)
  assert.deepEqual(await op(a, 'roll', turn), view)
  await op(a, 'leave')
  assert.equal((await op(b, 'state')).host, true)
  await op(b, 'leave')
  await op(b, 'state', {}, 404)
  const idle = await f.post(a, 'ludo', { action: 'create' })
  const db = new DatabaseSync(f.dir + '/family.sqlite')
  db.prepare('UPDATE ludo_rooms SET updated=0 WHERE code=?').run(idle.code)
  db.close()
  await op(a, 'state', { code: idle.code }, 404)
  await f.restart()
  const checked = new DatabaseSync(f.dir + '/family.sqlite', { readOnly: true })
  assert.equal(checked.prepare('SELECT count(*) AS n FROM ludo_rooms').get().n, 0)
  checked.close()
})
