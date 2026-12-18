import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceChecks, boost, cruise, newRace, setSplash, tick } from '../src/games/kart/race.ts'
import {
  advanceDraft,
  altitude,
  deck,
  draftTicks,
  launch,
  powerState,
} from '../src/games/kart/festival.ts'
import { courses, trackIds } from '../src/games/kart/track.ts'
import { upgrade, validEvent, result } from '../src/games/kart/series.ts'
import {
  elapsed,
  echoAt,
  stopwatch,
  timeAt,
  validRecord,
  validTrace,
} from '../src/games/kart/timeTrial.ts'
import { trialRecords } from '../src/games/kart/records.ts'

const solo = { race: false, assist: true, level: 1, splash: true, track: 'sky', trial: true }
const team = { ...solo, trial: false, race: true }
const state = (race, mode = 'trial') => ({
  id: 'festival',
  race,
  mode,
  waiting: false,
  seconds: 3,
  legs: [],
})
function lap(track = 'sky', fast = false) {
  const r = newRace({ ...solo, track }, 0, 3),
    c = r.cars[0]
  if (fast) launch(r)
  while (!c.finish && r.ticks < 5000) tick(r, { ...cruise, tap: fast && c.air === 12 })
  assert.ok(c.finish)
  return r
}
test('a timed start works once, respects the brake and cannot be repeated by resuming', () => {
  const r = newRace(solo, 0, 3),
    normal = newRace(solo, 0, 3)
  assert.ok(launch(r))
  assert.equal(launch(r), false)
  const braking = structuredClone(r)
  tick(braking, { ...cruise, brake: 1 })
  assert.equal(braking.cars[0].speed, 0)
  tick(r, cruise)
  tick(normal, cruise)
  assert.ok(r.cars[0].s > normal.cars[0].s)
  assert.equal(launch(normal), false)
  for (let i = 0; i < 80; i++) tick(r, cruise)
  assert.equal(boost(r.cars[0]), 1)
})
test('every ramp can award one trick, and only an airborne tap gives a landing boost', () => {
  for (const track of trackIds) {
    const t = courses[track]
    const plain = lap(track),
      fast = lap(track, true)
    assert.equal(plain.cars[0].stunts, 0)
    assert.equal(result(fast).stunts, t.ramps.length)
    assert.ok(elapsed(fast.trace) < elapsed(plain.trace))
    for (const m of t.ramps) {
      assert.ok(deck(t, m) > 0.9)
      assert.ok(echoAt(fast.trace, timeAt(fast.trace, m + 10)).rise > 1)
    }
  }
  const r = newRace(solo, 2, 1),
    c = r.cars[0]
  while (!c.air && r.ticks < 600) tick(r, { ...cruise, drift: true })
  assert.ok(c.air)
  assert.equal(c.trick, 0)
  assert.ok(tick(r, { ...cruise, tap: true }).includes('trick'))
  const copy = structuredClone(r)
  assert.ok(validEvent(state(copy), 'trial', solo))
  while (c.air) {
    const actions = { ...cruise, tap: true }
    assert.deepEqual(tick(r, actions), tick(copy, actions))
    assert.ok(altitude(courses.sky, c) >= 0)
  }
  assert.deepEqual(copy, r)
  assert.equal(c.stunts, 1)
  assert.ok(boost(c) > 1)
})
test('a row has three independent stars, the third gives speed and a magnet reaches across the road', () => {
  for (const t of Object.values(courses)) {
    assert.equal(t.stars.length, 12)
    assert.equal(new Set(t.stars.map((s) => s.s)).size, 12)
  }
  const r = newRace(solo, 0, 5),
    c = r.cars[0],
    events = []
  while (c.s < 46 && r.ticks < 400) events.push(...tick(r, cruise))
  assert.equal(c.stars, 3)
  assert.equal(events.filter((n) => n === 'star').length, 2)
  assert.equal(events.filter((n) => n === 'constellation').length, 1)
  assert.ok(boost(c) > 1)
  const race = newRace(team, 0, 7)
  Object.assign(race.cars[0], { s: 30.9, x: 4, speed: 14, item: '星星磁铁' })
  const no = structuredClone(race)
  tick(no, cruise)
  tick(race, { ...cruise, use: true })
  assert.equal(no.cars[0].stars, 0)
  assert.equal(race.cars[0].stars, 1)
  assert.equal(race.cars[0].magnet, 600)
})
test('drafting requires a moving car in line behind a rival and has a cooldown', () => {
  const r = newRace(team, 0, 7),
    [c, front] = r.cars,
    cues = []
  Object.assign(c, { s: 20, x: 0, speed: 13 })
  Object.assign(front, { s: 27, x: 2 })
  advanceDraft(r, c, cues)
  assert.equal(c.draft, 0)
  front.x = 0
  for (let i = 0; i < draftTicks - 1; i++) advanceDraft(r, c, cues)
  assert.equal(boost(c), 1)
  advanceDraft(r, c, cues)
  assert.deepEqual(cues, ['draft'])
  assert.ok(boost(c) > 1)
  for (let i = 0; i < 2 * draftTicks; i++) advanceDraft(r, c, cues)
  assert.equal(c.draft, 0)
  assert.equal(result(r).drafts, 1)
})
test('two pickups queue in order, no-target balls allow a swap, and family settings cover both slots', () => {
  const r = newRace(team, 0, 5),
    c = r.cars[0]
  for (const n of [1, 2]) {
    c.check = n
    c.s = courses.sky.checks[n]
    advanceChecks(r, c, c.s - 0.2, [])
  }
  assert.equal(c.item, '纸风车')
  assert.ok(c.reserve)
  const next = c.reserve
  tick(r, { ...cruise, use: true })
  assert.equal(c.item, next)
  assert.equal(c.reserve, null)
  assert.ok(c.fan)
  Object.assign(c, { item: '水花球', reserve: '泡泡汽水', slow: 20 })
  assert.ok(tick(r, { ...cruise, use: true }).includes('swap'))
  assert.equal(c.item, '泡泡汽水')
  assert.equal(c.reserve, '水花球')
  tick(r, { ...cruise, use: true })
  assert.equal(c.slow, 0)
  assert.ok(c.soda > 0)
  c.targetX = c.x
  c.warning = 1
  assert.ok(tick(r, cruise).includes('block'))
  assert.equal(c.slow, 0)
  c.reserve = '叶伞'
  setSplash(r, false)
  assert.deepEqual([c.item, c.reserve], ['纸风车', '纸风车'])
})
test('bounded per-course traces interpolate metres, preserve exact finish time and reject corruption', () => {
  for (const track of trackIds) {
    const r = lap(track),
      c = r.cars[0],
      trace = r.trace
    assert.equal(trace.length, 3 * (courses[track].length / 2 + 1))
    assert.ok(validTrace(trace, c.s, r.ticks))
    assert.equal(elapsed(trace), c.finish)
    assert.ok(validRecord({ version: 1, track, level: 1, trace }, track, 1))
    assert.equal(validRecord({ version: 1, track, level: 1, trace }, track, 2), false)
    assert.equal(echoAt(trace, 0).s, 0)
    assert.equal(echoAt(trace, r.ticks + 100).s, c.s)
    for (let s = 0; s < c.s; s += 1.5) assert.ok(Math.abs(echoAt(trace, timeAt(trace, s)).s - s) < 1e-6)
    for (const [i, v] of [
      [0, 1],
      [3, NaN],
      [6, trace[3]],
      [7, -801],
      [8, -2],
    ]) {
      const corrupt = trace.slice()
      corrupt[i] = v
      assert.equal(validTrace(corrupt, c.s, r.ticks), false)
    }
  }
  assert.equal(stopwatch(3601), '1:00.02')
  const r = newRace(solo, 0, 1)
  for (let i = 0; i < 1000; i++) tick(r, { ...cruise, brake: 1 })
  assert.equal(r.trace.length, 3)
})
test('only a faster full lap replaces the saved ghost, incompatible personal bests stay untouched', async () => {
  const slow = lap(),
    fast = lap('sky', true)
  const saved = { echobay: { version: 90 } },
    prizes = []
  const records = trialRecords({
    difficulty: 1,
    storage: { load: async (key) => saved[key], save: (key, data) => (saved[key] = data) },
    achievements: { emit: (name) => prizes.push(name) },
  })
  await records.load()
  records.start('sky')
  assert.equal(records.echo(50), undefined)
  records.finish('sky', slow.trace)
  records.start('sky')
  assert.deepEqual(records.echo(350), echoAt(slow.trace, 350))
  assert.match(records.finish('sky', fast.trace), /新纪录/)
  assert.deepEqual(prizes, ['超越昨天'])
  records.start('sky')
  assert.match(records.finish('sky', slow.trace), /还差/)
  assert.match(records.finish('sky', fast.trace), /追平/)
  assert.equal(saved.echosky.trace, fast.trace)
  records.start('bay')
  records.finish('bay', lap('bay').trace)
  assert.deepEqual(saved.echobay, { version: 90 })
})
test('v2 races keep the legacy rules for this run, and invalid v3 flight and trial data cannot resume', () => {
  const prev = { ...team, track: 'bay' }
  const old = newRace(prev, 0, 4)
  old.version = 2
  delete old.trace
  for (const c of old.cars) for (const name of Object.keys(powerState())) delete c[name]
  const data = upgrade(state(old, 'race'))
  assert.ok(validEvent(data, 'race', prev))
  assert.equal(launch(data.race), false)
  for (let n = 0; n < 450; n++) tick(data.race, cruise)
  assert.equal(data.race.cars[0].stars, 0)
  assert.equal(data.race.cars[0].air, 0)
  const fresh = newRace(solo, 0, 5)
  const snapshot = state(fresh)
  assert.ok(validEvent(snapshot, 'trial', solo))
  fresh.cars[0].air = 1
  assert.equal(validEvent(snapshot, 'trial', solo), false)
  fresh.cars[0].air = 0
  fresh.trace.push(1, 0, 0)
  assert.equal(validEvent(snapshot, 'trial', solo), false)
})
