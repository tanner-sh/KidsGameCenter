import test from 'node:test'
import assert from 'node:assert/strict'
import { hits, tracker } from '../src/games/fruit/tracking.ts'
test('fast cuts hit every fruit crossed, including tangents', () => {
  for (const x of [30, 250, 880]) assert.ok(hits({ x: 0, y: 20 }, { x: 1000, y: 20 }, { x, y: 32 }, 12))
  assert.ok(!hits({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 100, y: 0 }, 5))
})
test('mirrored hands keep identity across reordering and reset when closed or lost', () => {
  const track = tracker()
  const hand = (x, closed = false) =>
    Array.from({ length: 21 }, (_, i) => ({ x, y: closed ? 0.5 : 0.75 - i * 0.02 }))
  const [a, b] = track([hand(0.3), hand(0.7)], 0)
  assert.ok(a.x > b.x)
  const [c, d] = track([hand(0.7), hand(0.38)], 50)
  assert.equal(c.id, b.id)
  assert.equal(d.id, a.id)
  assert.equal(c.moving, false)
  assert.equal(d.moving, true)
  assert.deepEqual(track([hand(0.38, true)], 100), [])
  assert.equal(track([hand(0.38)], 150)[0].moving, false)
  track([], 180)
  assert.equal(track([hand(0.5)], 200)[0].moving, false)
  assert.equal(track([hand(0.6)], 500)[0].moving, false)
})
import { make, step, slice, launchBatch, batchSize, launchGap, compact, FLOOR } from '../src/games/fruit/physics.ts'
import { Kind, comboPoints, multiBonus, waveAt, isFruit } from '../src/games/fruit/kinds.ts'
const seq = (...v) => { let i = 0; return () => v[i++ % v.length] }
test('combo points follow the table and double power', () => {
  assert.equal(comboPoints(1, 0), 10)
  assert.equal(comboPoints(2, 0), 25)
  assert.equal(comboPoints(5, 0), 100)
  assert.equal(comboPoints(12, 0), 300)
  assert.equal(comboPoints(1, Kind.Bonus), 50)
  assert.equal(comboPoints(3, 0, true), 90)
  assert.equal(multiBonus(2), 0)
  assert.equal(multiBonus(4), 40)
})
test('waves cycle every 60 seconds', () => {
  assert.equal(waveAt(0).name, '热身')
  assert.equal(waveAt(20).name, '水果潮')
  assert.equal(waveAt(35).name, '金果时刻')
  assert.equal(waveAt(59).name, '冲刺')
  assert.equal(waveAt(61).name, '热身')
})
test('step moves bodies, counts missed fruit, and ignores halves, clouds and power fruit', () => {
  const fruit = make(10, FLOOR + 100, Kind.Apple, 50), cloud = make(10, FLOOR + 100, Kind.Cloud, 50)
  const power = make(10, FLOOR + 100, Kind.Freeze, 50), half = { ...make(10, FLOOR + 100, 0, 50), side: 1 }
  for (const b of [fruit, cloud, power, half]) b.vy = 10
  const list = [fruit, cloud, power, half, make(10, 300, 0, 50)]
  assert.equal(step(list, 0.016, { gravity: 700, frozen: false, idle: false, now: 0 }), 1)
  assert.equal(list.length, 1)
  assert.ok(list[0].y > 300)
})
test('frozen slows only whole fruit; idle only bobs', () => {
  const a = make(0, 100, 0, 50), b = { ...make(0, 100, 0, 50), side: 1 }
  step([a, b], 1, { gravity: 0, frozen: true, idle: false, now: 0 })
  assert.ok(a.spin < b.spin)
  const c = make(5, 100, 0, 50)
  step([c], 1, { gravity: 700, frozen: false, idle: true, now: 1 })
  assert.equal(c.y, 100)
})
test('slice yields two mirrored halves', () => {
  const o = make(100, 100, 0, 50)
  const [l, r] = slice(o, 10, 0, 10)
  assert.equal(l.side, -1)
  assert.equal(r.side, 1)
  assert.equal(l.vy + r.vy, 2 * (o.vy * 0.2 - 130))
  assert.equal(l.vx, r.vx)
})
test('launch batches stay in bounds and respect caps', () => {
  const wave = waveAt(0)
  const list = launchBatch({ w: 900, r: 55, gravity: 700, count: 5, easy: false, wave, clouds: true })
  assert.equal(list.length, 5)
  for (const b of list) { assert.ok(b.x >= 55 && b.x <= 845); assert.ok(b.vy < 0) }
  assert.equal(batchSize({ cap: 8, airborne: 8, easy: false, level: 2, wave, rush: false }), 0)
  assert.ok(batchSize({ cap: 18, airborne: 0, easy: true, level: 2, wave, rush: true }, seq(0.99)) <= 3)
  assert.ok(launchGap({ rain: true, easy: false, elapsed: 0, wave, scale: 1 }) < launchGap({ rain: false, easy: false, elapsed: 0, wave, scale: 1 }))
})
test('clouds never spawn when disabled', () => {
  const wave = waveAt(50)
  for (const b of launchBatch({ w: 900, r: 55, gravity: 700, count: 400, easy: false, wave, clouds: false, rand: Math.random }))
    assert.notEqual(b.type, Kind.Cloud)
  assert.ok(isFruit(Kind.Grape) && !isFruit(Kind.Cloud))
})
test('compact filters in place', () => {
  const a = [1, 2, 3, 4]; const ref = a
  compact(a, (n) => n % 2 === 0)
  assert.equal(ref, a); assert.deepEqual(a, [2, 4])
})
