import assert from 'node:assert/strict'
import test from 'node:test'
import { courses, courseFor, trackIds } from '../src/games/kart/track.ts'
import { newRace, tick, cruise, advanceChecks, advice, place } from '../src/games/kart/race.ts'
import {
  validEvent,
  upgrade,
  standing,
  result,
  summary,
  rewards,
  awards,
  events,
} from '../src/games/kart/series.ts'
import { GameLoop } from '../src/runtime/GameLoop.ts'

const easy = { level: 1, assist: true, splash: true, race: false }
const sprint = { ...easy, race: true, sprint: true }
function lap(input, opts = easy) {
  const r = newRace(opts, 0, 1)
  while (!r.cars[0].finish && r.ticks < 5500) tick(r, { ...cruise, ...input(r.cars[0]) })
  assert.ok(r.cars[0].finish)
  return r
}
test('three courses share continuous geometry, checkpoints, supplies and steering hints', () => {
  for (const t of Object.values(courses)) {
    assert.deepEqual(t.at(-1), t.at(t.length - 1))
    assert.deepEqual(t.at(0), t.at(t.length))
    const [a, b, c] = t.gates
    assert.deepEqual(t.checks, [a.s, t.supplies[0].s, b.s, c.s, t.length])
    assert.equal(t.supplies[1].s, b.s)
    assert.equal(Math.sign(t.curvature(c.s - 16)), t.turn)
    assert.ok(t.lesson.drift > t.lesson.select && t.lesson.select > t.lesson.aim)
    for (let s = 0; s < t.length; s++) {
      const p = t.at(s),
        q = t.at(s + 1)
      assert.ok(Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - 1) < 0.002)
      assert.ok(t.width(s) * Math.abs(t.curvature(s)) < 0.5)
    }
  }
})
test('automatic finish gives two bells, a light left input gives all three', () => {
  for (const track of trackIds) {
    const r = lap(() => ({}), { ...easy, track })
    assert.equal(r.cars[0].gateMask, 5)
    assert.match(advice(r), /左/)
    assert.deepEqual(rewards(result(r)), [awards[track][0]])
  }
  let full = 0
  for (const start of [369, 373, 377, 381, 385])
    for (const steer of [-0.2, -0.25, -0.3, -0.35, -0.4])
      for (const length of [8, 11, 14, 17, 20]) {
        const r = lap((c) => (c.s >= start && c.s < start + length ? { steer } : {}))
        if (r.cars[0].triple) full++
      }
  assert.ok(full >= 120)
})
test('all gates can be linked on both levels, identically at 30 and 60 fps', () => {
  for (const t of Object.values(courses))
    for (const level of [1, 2]) {
      function replay(fps) {
        const r = newRace({ ...easy, track: t.id, level }, 0, 2)
        const c = r.cars[0],
          loop = new GameLoop()
        loop.fixed(() => {
          const next = t.gates.find((g) => g.s > c.s && g.s - c.s < 54)
          const lane = next === t.gates[1] ? (t.id === 'bay' ? -4.5 : -2.1) : 0
          const aim = t.curvature(c.s + 3) * (level === 1 ? 4 : 16) + 0.17 * (lane - c.x)
          const drift = !!next && next.s - c.s > 3 && next.s - c.s < 21
          const magnitude = next === t.gates[1] && t.id === 'bay' && level === 1 ? 0.18 : 0.26
          const steer = drift ? Math.sign(t.curvature(next.s - 6)) * magnitude : aim
          tick(r, { ...cruise, steer, drift })
        })
        for (let n = 0; n < fps * 90 && !c.finish; n++) loop.advance(1000 / fps)
        assert.equal(c.chains, 3, t.id + ' ' + level)
        assert.equal(c.s, t.length)
        assert.deepEqual(rewards(result(r)), awards[t.id])
        return r
      }
      assert.deepEqual(replay(30), replay(60))
    }
})
test('bay lighthouse accepts both ribbons once, the unmarked gap is neutral', () => {
  const gate = courses.bay.gates[2]
  for (const x of [-3, 0, 3]) {
    const r = newRace({ ...easy, track: 'bay' }, 0, 123)
    const car = r.cars[0]
    Object.assign(car, { s: gate.s + 0.2, x, check: 3, link: 9 })
    advanceChecks(r, car, gate.s - 0.05, [])
    car.x = -x
    advanceChecks(r, car, gate.s - 0.05, [])
    assert.equal(car.check, 4)
    assert.equal(car.chains, x ? 1 : 0)
  }
})
test('two cars can link the opposite lighthouse bands on the same tick', () => {
  const r = newRace({ ...sprint, track: 'bay' }, 0, 25)
  const gate = courses.bay.gates[2]
  const pair = r.cars.slice(0, 2)
  for (const car of pair)
    Object.assign(car, { s: gate.s - 0.02, x: gate.bands[car.id].x, speed: 14, check: 3, link: 9 })
  assert.deepEqual(tick(r, cruise), ['chain', 'save'])
  tick(r, cruise)
  for (const car of pair)
    assert.deepEqual([car.check, car.chains, car.chainMask, car.bellCount], [4, 1, 4, 1])
})
test('advice recognises a deliberate supply choice, early release and passing after a link', () => {
  const race = newRace(sprint, 0, 24)
  const c = race.cars[0]
  Object.assign(c, { s: 401, check: 2, x: 3, gateMask: 1 })
  advanceChecks(race, c, 399, [])
  assert.equal(c.item, '纸风车')
  c.gateMask |= 4
  assert.match(advice(race), /弯道补给/)
  assert.doesNotMatch(advice(race), /往左/)
  race.notes.release = 578
  Object.assign(c, { s: 600.1, check: 3, x: 0 })
  advanceChecks(race, c, 599, [])
  assert.match(advice(race), /合起来再松手/)
  const pass = newRace(sprint, 0, 42)
  Object.assign(pass.cars[0], { s: 600.1, x: 0, speed: 15, check: 3, link: 9 })
  advanceChecks(pass, pass.cars[0], 599, [])
  Object.assign(pass.cars[1], { s: 600.15, x: 3, speed: 5, check: 4 })
  tick(pass, cruise)
  assert.match(advice(pass), /花田响了两声，你超过了白兔/)
})
test('a v1 creek save keeps the old gate and finish, unknown versions are refused', () => {
  const raw = newRace(easy, 0, 3)
  for (let i = 0; i < 1100; i++) tick(raw, cruise)
  for (const k of ['sprint', 'track', 'pace', 'notes']) delete raw[k]
  raw.version = 1
  const old = { race: raw, id: 'abc', seconds: 18 }
  const data = upgrade(old)
  assert.ok(validEvent(data, 'practice', easy))
  assert.equal(data.race.seed, raw.seed)
  assert.equal(data.race.cars[0].s, raw.cars[0].s)
  assert.equal(courseFor(data.race).gates[1].x, -3)
  assert.deepEqual(upgrade(data), data)
  for (let i = 0; i < 4000; i++) tick(data.race, cruise)
  assert.equal(data.race.cars[0].gateMask, 7)
  const future = { ...old, race: { ...raw, version: 9 } }
  assert.equal(upgrade(future), future)
  assert.ok(!validEvent(future, 'practice', easy))
})
test('cup uses stable driver IDs, finishes opponents privately and respects shared ranks', () => {
  const race = lap((c) => ({ steer: 14 * courses.valley.curvature(c.s) - 0.18 * c.x }), sprint)
  const saved = structuredClone(race)
  const leg = result(race)
  assert.deepEqual(race, saved)
  assert.equal(leg.places[0], place(race))
  assert.deepEqual([...leg.places].sort(), [1, 2, 3, 4])
  const next = newRace({ ...sprint, track: 'bay' }, 0, 3)
  const data = { id: 'abc', seconds: 51, mode: 'cup', race: next, legs: [leg], waiting: true }
  assert.ok(validEvent(data, 'cup', sprint))
  for (const broken of [
    { mode: 'relay' },
    { legs: [] },
    { race: { ...next, track: 'grove' } },
    { legs: [{ ...leg, places: [4] }] },
  ])
    assert.ok(!validEvent({ ...data, ...broken }, 'cup', sprint))
  const tied = standing(
    [
      [1, 2, 3, 4],
      [2, 1, 4, 3],
      [1, 1, 3, 4],
    ].map((places) => ({ ...leg, places })),
  )
  assert.deepEqual(
    tied.map((p) => p.rank),
    [1, 1, 3, 4],
  )
})
test('relay keeps both bell counts but only the first leg goes into child statistics', () => {
  const first = result(lap(() => ({})))
  const second = { ...first, bells: 3, gates: 7, chains: 3, marks: 7, triple: true, best: 3 }
  const legs = [first, second]
  assert.equal(summary(legs).kart_gates, 5)
  assert.equal(summary(legs.slice(0, 1)).kart_chains, 0)
  const valid = {
    id: 'relay1',
    seconds: 23,
    mode: 'relay',
    race: newRace(easy, 0, 14),
    legs: [first],
    waiting: true,
  }
  assert.ok(validEvent(valid, 'relay', easy))
  assert.ok(!validEvent({ ...valid, legs }, 'relay', easy))
  assert.ok(!validEvent({ ...valid, legs: [{ ...first, track: 'grove' }] }, 'relay', easy))
  assert.equal(new Set(Object.values(events).map((e) => e.slot)).size, 4)
})
test('challenge racing rewards linking gates over precise steering alone (96 grids)', () => {
  const { gates, curvature, wrap } = courses.valley
  const wins = [0, 0]
  for (const drift of [false, true])
    for (let driver = 0; driver < 3; driver++)
      for (let i = 1; i <= 32; i++) {
        const seed = Math.imul(i, 2654435761) >>> 0
        const r = newRace({ ...easy, race: true, level: 2 }, driver, seed),
          c = r.cars[0]
        while (!c.finish && r.ticks < 10000) {
          const d = wrap(c.s)
          const input = { ...cruise, steer: curvature(c.s) * 14 - c.x * 0.18 }
          if (drift && gates.some((g) => g.s - d > 4 && g.s - d < 20)) {
            input.steer = -0.26
            input.drift = true
          }
          tick(r, input)
        }
        assert.ok(c.finish)
        if (place(r) === 1) wins[Number(drift)]++
      }
  console.log('Creek wins out of 96, steering / drift', wins)
  assert.ok((wins[1] - wins[0]) / 96 >= 0.15)
})
