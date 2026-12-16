import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../shared/ludo.mjs'
import * as F from '../src/games/fruit/missions.ts'
import * as P from '../src/games/bowling/physics.ts'
import {
  sweep,
  release,
  drillWorld,
  objective,
  flick,
  trajectory,
} from '../src/games/bowling/challenges.ts'

test('Stroke scoring isolates hands, reversals and long pauses', () => {
  const a = F.newSwing(0, 300, 0),
    b = F.newSwing(300, 300, 0)
  F.segment(a, 40, 0, 10)
  assert.deepEqual(
    [a, a, b, a, a].map((s) => F.addCut(s, 0)),
    [0, 0, 0, 20, 20],
  )
  F.segment(a, -12, 0, 20)
  assert.equal(F.addCut(a, 1), 0)
  F.segment(a, -20, 0, 260)
  assert.equal(a.count, 0)
  assert.equal(b.count, 1)
  assert.ok(
    F.along({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 0 }, 10) <
      F.along({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 65, y: 0 }, 10),
  )
})
test('Recipe last pair shares a stroke, duo players stay on their side', () => {
  const t = F.order('juice', 2, 0)
  assert.ok(F.collect(t, 0, 0, [0]))
  assert.ok(!F.collect(t, 0, 0, [0]))
  assert.ok(!F.collect(t, 1, 0, [1]))
  assert.ok(F.collect(t, 1, 0, [1, 0]))
  assert.ok(F.complete(t))
  const duo = F.order('duo', 1, 0)
  assert.equal(F.collect(duo, 0, 1, [0]), false)
  for (const side of [1, 0, 0, 1]) assert.ok(F.collect(duo, side, side, [side]))
  assert.ok(F.complete(duo))
})
test('Coop never rolls for completed players, relay always offers assistance', () => {
  const rolls = []
  for (const size of [1, 2, 4])
    for (let seed = 1; seed <= 1000; seed++) {
      const s = L.create({ size, seed, mode: 'coop', players: [{}, {}] })
      const pick = L.mulberry32(seed + 118811)
      let chance = false
      while (s.phase !== 'done') {
        assert.ok(s.rolls < 1500)
        assert.ok(!s.players[s.turn].pos.every((x) => x === L.GOAL))
        if (s.energy && s.players.every((p) => p.pos.some((x) => x !== L.GOAL))) chance = true
        L.rollDice(s)
        const moves = L.legalMoves(s)
        if (moves.length) L.move(s, moves[Math.floor(pick() * moves.length)])
      }
      if (size === 1) {
        assert.ok(chance)
        rolls.push(s.rolls)
      }
    }
  const median = rolls.sort((a, b) => a - b)[500]
  console.log('Relay median rolls', median)
  assert.ok(median <= 35)
})
test('Boost, landing shield, route preview, legacy state and completed race seat', () => {
  const s = L.create({ level: 2, size: 1, mode: 'coop', players: [{}, {}] })
  s.energy = 2
  s.players[0].pos = [50]
  s.players[1].pos = [56]
  L.support(s, 1)
  L.support(s, 1, 'shield')
  assert.throws(() => L.support(s, 1))
  L.rollDice(s, 1)
  L.move(s, 0)
  L.rollDice(s)
  assert.ok(s.roll >= 4)
  L.move(s, 0)
  assert.equal(s.turn, 0)
  assert.equal(s.players[1].pos[0], L.GOAL)
  assert.deepEqual(L.route(2, 14, 2, 0).path, [14, 15, 16, 28, 32])
  assert.deepEqual(L.route(2, 56, 3, 0).path, [56, 57, 56, 55])
  assert.ok(L.route(1, 9, 1, 0).mystery)
  const legacy = L.create({ mode: 'coop', players: [{}, {}] })
  delete legacy.size
  legacy.players[0].pos = [57, 57]
  L.resumeTurn(legacy)
  assert.equal(legacy.turn, 1)
  const race = L.create({ level: 2, players: [{}, {}, {}] })
  delete race.size
  assert.ok(L.valid(race))
  race.players[0].pos = [57, 57, 57, 51]
  L.rollDice(race, 6)
  L.move(race, 3)
  assert.equal(race.turn, 1)
})
test('Bowling target sweep, fixed step replay, curves and practice', () => {
  let hits = 0,
    strikes = 0
  for (const speed of [8.2, 9.6, 12.4])
    for (const x of [-0.35, 0, 0.35]) {
      let count = 0
      for (let i = 0; i < 360; i++) {
        const angle = release(2, x, sweep(i / 90, 2), speed)
        const w = P.createWorld(
          2,
          P.pinLayout(2).map((p) => p.id),
          x,
        )
        P.launchBall(w, { speed, angle })
        while (!w.settled) P.stepPhysics(w, 1 / 60)
        const n = P.fallenPinIds(w).length
        if (n) count++
        if (n === 10) strikes++
      }
      assert.ok(count >= 270 && count <= 324)
      hits += count
    }
  console.log('Bowling 3240 shots', hits, 'hits', strikes, 'strikes')
  for (const mode of ['spare', 'training', 'target', 'pattern'])
    for (const n of [0, 1, 2]) {
      const simulate = (fps) => {
        const w = drillWorld(mode, n, 1, 0)
        const aim = objective(mode, n, w)
        assert.ok(aim.goals.every((id) => w.pins.some((p) => p.id === id)))
        P.launchBall(w, { angle: 0, speed: 9.6 })
        while (!w.settled) for (let i = 0; i < 60 / fps; i++) P.stepPhysics(w, 1 / 60)
        return P.fallenPinIds(w)
      }
      assert.deepEqual(simulate(30), simulate(60))
    }
  const points = [
    { x: 0, y: 200, t: 0 },
    { x: 26, y: 70, t: 100 },
    { x: 40, y: 0, t: 175 },
  ]
  const a = flick(points, 250, 2)
  assert.equal(a.spin, 0)
  points[1].x = 0
  assert.ok(flick(points, 250, 2).spin > 0)
  assert.ok(trajectory(2, -0.35, release(2, -0.35, 0.27, 9.6), 9.6, 0, P.HEAD_PIN_Z).at(-1).x > 0.24)
})
