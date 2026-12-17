import assert from 'node:assert/strict'
import test from 'node:test'
import { at, curvature, length, width, wrap } from '../src/games/kart/track.ts'
import {
  advanceChecks,
  boost,
  cancelDrift,
  cruise,
  newRace,
  place,
  setSplash,
  tick,
  validSave,
} from '../src/games/kart/race.ts'
import { readPad, standard, stick } from '../src/sdk/gamepad.ts'
import { GameLoop } from '../src/runtime/GameLoop.ts'

const options = { race: true, level: 1, splash: true, assist: true }
const make = (overrides = {}) => newRace({ ...options, ...overrides }, 0, 617)
function run(r, ticks, input = cruise) {
  const events = []
  for (let i = 0; i < ticks; i++) events.push(...tick(r, input))
  return events
}
test('closed centreline, smooth join, width and road metres', () => {
  assert.deepEqual(at(0), at(length))
  assert.deepEqual(at(-4), at(716))
  for (let i = 0; i < length; i++) {
    const p = at(i),
      q = at(i + 1),
      b = at(i, width(i))
    assert.ok(Math.abs(Math.hypot(p.x - q.x, p.z - q.z) - 1) < 0.001)
    assert.ok(Math.abs(Math.hypot(p.x - b.x, p.z - b.z) - width(i)) < 0.001)
    assert.ok(Math.abs(curvature(i)) < 0.04)
  }
})
test('one lap: all three timing windows are reachable, drift only earns on a bend', () => {
  const r = make({ race: false }),
    c = r.cars[0]
  run(r, 94, { ...cruise, drift: true, steer: 0.25 })
  assert.equal(c.charge, 0)
  let saves = 0
  for (let i = 0; !c.finish && i < 4500; i++) {
    const drift = [220, 400, 600].some((d) => d - c.s > 3 && d - c.s < 21)
    const events = tick(r, { ...cruise, steer: drift ? -0.26 : 0, drift, use: c.held === 60 })
    if (events.includes('save')) saves++
    if (events.includes('chain')) assert.equal(c.wind, 96)
  }
  assert.equal(saves, 4)
  assert.equal(c.lap, 1)
  assert.equal(c.best, 3)
  assert.equal(c.chains, 3)
  assert.equal(c.triple, true)
  assert.deepEqual(tick(r, cruise), [])
})
test('arcade handling never powers through braking, accidental cancellation or wall contact', () => {
  const r = make({ race: false }),
    c = r.cars[0]
  c.s = 112
  c.speed = 15
  const held = { ...cruise, drift: true, steer: -0.33 }
  assert.ok(run(r, 35, held).includes('charge'))
  cancelDrift(c)
  assert.ok(!tick(r, cruise).includes('release'))
  run(r, 35, held)
  assert.ok(!tick(r, { ...held, drift: false, brake: 1 }).includes('release'))
  assert.equal(c.charge, 0)
  run(r, 40, { ...cruise, brake: 1 })
  assert.equal(c.speed, 0)
  c.x = -width(c.s) + 0.961
  c.angle = -0.7
  c.speed = 15
  assert.ok(tick(r, held).includes('bump'))
  assert.ok(c.speed > 5.9 && Math.abs(c.x) <= width(c.s) - 0.96)
  assert.equal(c.charge, 0)
  assert.equal(boost({ ...c, wind: 48, dash: 19, fan: 2, wing: 1 }), 1.22)
})
test('start, reverse, missed gate, outside supply and skipped gates cannot grant a lap', () => {
  const r = make(),
    c = r.cars[0],
    events = []
  for (const [prev, now] of [
    [-1, 1],
    [719, 721],
    [221, 219],
  ]) {
    c.s = now
    advanceChecks(r, c, prev, events)
    assert.equal(c.check, 0)
    assert.equal(c.lap, 0)
  }
  c.x = 5
  c.s = 221
  advanceChecks(r, c, 219, events)
  assert.equal(c.gateMask, 0)
  c.s = 281
  advanceChecks(r, c, 279, events)
  assert.equal(c.item, '纸风车')
  c.item = null
  advanceChecks(r, c, 279, events)
  assert.equal(c.item, null)
  c.s = 401
  advanceChecks(r, c, 399, events)
  assert.ok(c.item)
  assert.equal(c.pickups, 2)
  c.s = 601
  c.x = 0
  advanceChecks(r, c, 599, events)
  c.s = 721
  advanceChecks(r, c, 719, events)
  assert.equal(c.lap, 1)
  assert.equal(c.bellCount, 1)
})
test('same-step finishes use crossing fraction, not iteration order', () => {
  const r = make()
  const [a, b] = r.cars
  for (const c of [a, b]) {
    c.s = 1440.2
    c.lap = 1
    c.check = 4
  }
  r.ticks = 6100
  advanceChecks(r, a, 1439.86, [])
  advanceChecks(r, b, 1439.93, [])
  assert.equal(place(r), 2)
  assert.equal(place(r, b), 1)
})
test('attack requires a target, gives warning, permits dodging and respects immunity and settings', () => {
  const r = make(),
    [a, b] = r.cars
  a.item = '水花球'
  b.x = 4.7
  r.cars[2].x = 4.4
  assert.ok(tick(r, { ...cruise, use: true }).includes('empty'))
  assert.equal(a.item, '水花球')
  b.x = a.x
  tick(r, { ...cruise, use: true })
  assert.equal(b.warning, 48)
  assert.equal(a.item, null)
  a.warning = 1
  a.targetX = a.x
  a.item = '叶伞'
  tick(r, { ...cruise, use: true })
  assert.ok(a.slow > 0)
  a.warning = 1
  a.targetX = a.x
  assert.ok(tick(r, cruise).includes('block'))
  a.warning = 1
  a.targetX = a.x + 2
  assert.ok(tick(r, cruise).includes('dodge'))
  a.item = '水花球'
  a.warning = 3
  setSplash(r, false)
  assert.equal(a.item, '纸风车')
  assert.equal(a.warning, 0)
  tick(r, { ...cruise, use: true })
  assert.equal(boost(a), 1.2)
  a.item = '蜻蜓翼'
  tick(r, { ...cruise, use: true })
  assert.equal(boost(a), 1.22)
})
test('a mid-race save reproduces all AI actions and results, and rejects wrong profiles of play', () => {
  const r = make({ level: 2 })
  run(r, 1200)
  const data = JSON.parse(JSON.stringify({ id: 'test', race: r, seconds: 20 }))
  assert.ok(validSave(data, r))
  assert.ok(!validSave(data, options))
  assert.ok(!validSave(data, { ...r, race: false }))
  assert.ok(!validSave({ ...data, race: { ...r, cars: [] } }, r))
  const clone = structuredClone(data)
  clone.race.cars[0].driver = 5
  assert.ok(!validSave(clone, r))
  for (const bad of [{ driver: 0 }, { check: 0 }, { finish: 10 }, { wind: -1 }, { s: 2 ** 31 }]) {
    const corrupt = structuredClone(data)
    Object.assign(corrupt.race.cars[1], bad)
    assert.ok(!validSave(corrupt, r))
  }
  run(r, 6800)
  run(data.race, 6800)
  assert.deepEqual(data.race, r)
  assert.equal(r.cars[0].lap, 3)
})
test('a wall rescue preserves the checked section and rewards, and braking never triggers it', () => {
  const r = make({ race: false, level: 2 })
  const c = r.cars[0]
  Object.assign(c, { s: 285, check: 2, item: '纸风车', gateMask: 1, bellCount: 1, speed: 12, x: 5.04 })
  const wall = { ...cruise, steer: 1 }
  assert.ok(!run(r, 200, { ...wall, brake: 1 }).includes('rescue'))
  assert.ok(run(r, 190, wall).includes('rescue'))
  assert.equal(c.check, 2)
  assert.equal(c.item, '纸风车')
  assert.equal(c.gateMask, 1)
  assert.ok(validSave({ id: 'rescue', race: r, seconds: 35 }, r))
})
test('30 and 60 fps replays yield identical laps, supplies and finish order', () => {
  const replay = (fps) => {
    const r = make({ level: 2 }),
      loop = new GameLoop()
    loop.fixed(() => {
      const c = r.cars[0],
        d = wrap(c.s)
      tick(r, {
        ...cruise,
        steer: curvature(c.s) * 14 - c.x * 0.18,
        drift: d > 178 && d < 213,
        use: c.held === 88,
      })
    })
    for (let i = 0; i < fps * 150 && !r.cars[0].finish; i++) loop.advance(1000 / fps)
    assert.equal(r.cars[0].lap, 3)
    assert.ok(r.cars[0].pickups >= 3)
    return r
  }
  assert.deepEqual(replay(30), replay(60))
})
test('gamepad requires standard mapping, ignores centre jitter, preserves analog input', () => {
  const p = {
    connected: true,
    mapping: '',
    axes: [-0.1, 0],
    buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
  }
  assert.ok(!standard(null) && !standard(p))
  p.mapping = 'standard'
  assert.ok(standard(p) && readPad(p).centered)
  assert.equal(stick(1), 1)
  p.axes[0] = -0.85
  p.buttons[7].value = 0.52
  p.buttons[0].pressed = true
  const { keys, controls } = readPad(p)
  assert.ok(keys.left && controls.steer < -0.5 && controls.drift)
  assert.ok(Math.abs(controls.gas - 0.5) < 0.0001)
  p.buttons[15].pressed = true
  assert.equal(readPad(p).controls.steer, 1)
})
