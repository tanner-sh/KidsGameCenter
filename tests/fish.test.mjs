import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { catalog } from '../shared/catalog.mjs'
import {
  SPECIES,
  createSwimPath,
  evalBezier,
  evalBezierTangent,
  createMission,
} from '../src/games/fish/species.ts'
import { FishEngine } from '../src/games/fish/engine.ts'

test('fish manifest passes catalog validation', () => {
  const manifest = JSON.parse(readFileSync('src/games/fish/manifest.json', 'utf8'))
  const { games, slots, badges } = catalog({ '../games/fish/manifest.json': manifest })
  assert.equal(games.length, 1)
  assert.equal(games[0].id, 'fish')
  assert.equal(games[0].engine, 'canvas')
  assert.ok(slots.has('fish-1-best'))
  assert.ok(slots.has('fish-1-dex'))
  assert.ok(badges.has('初次捉鱼'))
  assert.ok(badges.has('鲸鱼朋友'))
})

test('bezier swim path evaluates endpoints and non-zero tangents', () => {
  const path = createSwimPath(900, 600, 28, () => 0.3)
  const start = evalBezier(path, 0)
  const end = evalBezier(path, 1)
  const tan = evalBezierTangent(path, 0.5)
  assert.equal(start.x, path.p0.x)
  assert.equal(end.x, path.p3.x)
  assert.ok(Math.hypot(tan.x, tan.y) > 0)
  assert.ok(path.length > 900)
})

test('cannon aiming, firing, fish capture, rainbow wave, and timed round end', () => {
  let caughtEvents = 0
  let ended = false
  const engine = new FishEngine(800, 600, {
    mode: 'timed',
    difficulty: 1,
    rng: () => 0.25,
    events: {
      onCatch: () => caughtEvents++,
      onRoundEnd: () => {
        ended = true
      },
    },
  })

  // Place a predictable clownfish directly above the cannon
  const target = engine.state.fishes[0]
  target.speciesId = 'clownfish'
  target.hp = 1
  target.maxHp = 1
  target.t = 0.5
  target.path = {
    p0: { x: 400, y: 300 },
    p1: { x: 400, y: 300 },
    p2: { x: 400, y: 300 },
    p3: { x: 400, y: 300 },
    length: 1000,
  }
  target.x = 400
  target.y = 300

  assert.equal(engine.fireAt(400, 300), true)
  assert.equal(engine.state.bullets.length, 1)

  // Step simulation until bullet hits and captures fish
  for (let i = 0; i < 30; i++) engine.update(1 / 60)

  assert.ok(caughtEvents >= 1)
  assert.ok(engine.state.score > 0)
  assert.ok(engine.state.caught >= 1)
  assert.ok(engine.state.dex.clownfish >= 1)

  // Rainbow wave triggers only at 100% charge
  assert.equal(engine.triggerRainbowWave(), 0)
  engine.state.rainbowCharge = 100
  const burstCount = engine.triggerRainbowWave()
  assert.ok(burstCount >= 0)
  assert.equal(engine.state.rainbowCharge, 0)

  // Mission helper returns valid mission
  const m = createMission(0, () => 0.1)
  assert.ok(m.target >= 1 && m.reward > 0)
  assert.equal(SPECIES.length, 10)

  // Timed round finishes cleanly when timer expires
  engine.state.timeLeft = 0.02
  engine.update(0.05)
  assert.equal(engine.state.finished, true)
  assert.equal(ended, true)
})
