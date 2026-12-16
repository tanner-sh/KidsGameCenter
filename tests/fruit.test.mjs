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
