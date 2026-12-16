import test from 'node:test'
import assert from 'node:assert/strict'
import * as B from '../shared/bowling.mjs'
import { createWorld, launchBall, stepPhysics, fallenPinIds, LANE_HALF_W } from '../src/games/bowling/physics.ts'

test('standard 10-frame 10-pin perfect game scores 300', () => {
  let state = B.createGame(2)
  for (let i = 0; i < 12; i++) {
    const res = B.applyRoll(state, B.fullRack(10))
    assert.equal(res.event, 'strike')
    state = res.state
  }
  assert.equal(state.done, true)
  assert.equal(state.strikes, 12)
  assert.equal(state.maxStreak, 12)
  const board = B.scoreBoard(state.rolls, 2)
  assert.equal(board.total, 300)
  assert.equal(board.frames[9].symbols.join(''), 'XXX')
})

test('sprout 5-frame 6-pin perfect game scores 90', () => {
  let state = B.createGame(1)
  for (let i = 0; i < 7; i++) {
    const res = B.applyRoll(state, B.fullRack(6))
    assert.equal(res.event, 'strike')
    state = res.state
  }
  assert.equal(state.done, true)
  const board = B.scoreBoard(state.rolls, 1)
  assert.equal(board.total, 90)
  assert.equal(board.frames.length, 5)
})

test('spares, open frames, gutters and 10th frame bonus roll compute accurately', () => {
  // 全 5 补中（21 投全 5），标准保龄球应为 150 分
  const allSpares = Array(21).fill(5)
  const sb = B.scoreBoard(allSpares, 2)
  assert.equal(sb.done, true)
  assert.equal(sb.total, 150)
  assert.deepEqual(sb.frames[0].symbols, ['5', '/'])
  assert.deepEqual(sb.frames[9].symbols, ['5', '/', '5'])

  // 混合：第 1 轮 0+0 (洗沟)，第 2 轮 3+3 (萌芽补中)，第 3-5 轮全 2+2
  let s = B.createGame(1)
  let r = B.applyRoll(s, [])
  assert.equal(r.event, 'gutter')
  s = r.state
  r = B.applyRoll(s, [])
  assert.equal(r.event, 'gutter')
  s = r.state
  r = B.applyRoll(s, [0, 1, 2])
  assert.equal(r.event, 'open')
  assert.equal(r.state.standing.length, 3)
  s = r.state
  r = B.applyRoll(s, [3, 4, 5])
  assert.equal(r.event, 'spare')
  assert.equal(r.state.spares, 1)
  assert.equal(r.state.standing.length, 6)
})

test('serialize and deserialize preserve valid state and reject corrupted payloads', () => {
  let s = B.createGame(1, { skin: 'solar', control: 'tap' })
  s = B.applyRoll(s, [0, 1]).state
  const raw = B.serialize(s)
  const restored = B.deserialize(raw)
  assert.ok(restored)
  assert.equal(restored.level, 1)
  assert.equal(restored.skin, 'solar')
  assert.equal(restored.control, 'tap')
  assert.deepEqual(restored.rolls, [2])
  assert.deepEqual(restored.standing, [2, 3, 4, 5])

  assert.equal(B.deserialize(''), null)
  assert.equal(B.deserialize('{bad json'), null)
  assert.equal(B.deserialize(JSON.stringify({ version: 2, level: 1, rolls: [] })), null)
  assert.equal(B.deserialize(JSON.stringify({ version: 1, level: 1, rolls: [99], standing: [] })), null)
})

test('physics: center throw knocks pins and settles cleanly', () => {
  const world = createWorld(2, B.fullRack(10), 0)
  launchBall(world, { angle: 0.02, speed: 10.5 })
  let ticks = 0
  while (!world.settled && ticks < 400) {
    stepPhysics(world, 1 / 60)
    ticks++
  }
  assert.equal(world.settled, true)
  const fallen = fallenPinIds(world)
  assert.ok(fallen.length >= 6, `expected center throw to knock >= 6 pins, got ${fallen.length}`)
})

test('physics: sprout mode bumpers bounce angled throw back into lane', () => {
  const world = createWorld(1, B.fullRack(6), 0)
  launchBall(world, { angle: 0.34, speed: 9.5 })
  let bounces = 0
  for (let i = 0; i < 360 && !world.settled; i++) {
    const ev = stepPhysics(world, 1 / 60)
    bounces += ev.bumperHits.length
    assert.ok(Math.abs(world.ball.x) <= LANE_HALF_W + 0.001)
  }
  assert.ok(bounces >= 1, 'expected at least one bumper bounce in sprout mode')
  assert.equal(world.ball.inGutter, 0)
})

test('physics: standard mode steep angled throw enters gutter without knocking pins', () => {
  const world = createWorld(2, B.fullRack(10), 0.28)
  launchBall(world, { angle: 0.4, speed: 9.5 })
  let entered = false
  for (let i = 0; i < 360 && !world.settled; i++) {
    const ev = stepPhysics(world, 1 / 60)
    if (ev.gutterEntered) entered = true
  }
  assert.equal(entered, true)
  assert.equal(fallenPinIds(world).length, 0)
})

test('clearing after a miss counts as a spare, including bonus rolls and legacy saves', () => {
  for (const level of [1, 2]) {
    const { pins, frames } = B.configFor(level)
    const play = (rolls) => rolls.reduce((s, n) => B.applyRoll(s, n).state, B.createGame(level))
    const result = B.applyRoll(play([0]), pins)
    assert.equal(result.event, 'spare')
    assert.equal(result.state.spares, 1)
    assert.equal(result.state.strikes, 0)
    const old = { ...result.state, strikes: 1, spares: 0, streak: 1, maxStreak: 1 }
    assert.deepEqual(B.deserialize(B.serialize(old)), result.state)
    const prefix = Array(frames - 1).fill(pins)
    assert.equal(B.applyRoll(play([...prefix, pins, 0]), pins).event, 'spare')
    assert.equal(B.applyRoll(play([...prefix, 0, pins]), pins).event, 'strike')
  }
})
