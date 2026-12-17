import test from 'node:test'
import assert from 'node:assert/strict'
import { GameLoop } from '../src/runtime/GameLoop.ts'
import { GameClock } from '../src/runtime/GameClock.ts'
import { ResourceScope } from '../src/runtime/ResourceScope.ts'
import { catalog, slotKey } from '../shared/catalog.mjs'
import { games, slots } from '../backend/catalog.mjs'
import { setTimeout as wait } from 'node:timers/promises'

test('fixed-step simulation is refresh-rate independent and bounded after a stall', () => {
  for (const hz of [30, 60, 90, 120]) {
    const loop = new GameLoop()
    let steps = 0,
      frames = 0
    loop.fixed(() => steps++)
    loop.frame(() => frames++)
    for (let i = 0; i < hz; i++) loop.advance(1000 / hz)
    assert.equal(steps, 60)
    assert.equal(frames, hz)
    loop.advance(9000)
    assert.equal(steps, 66)
  }
})
test('idle and paused loops release RAF and never accumulate paused time', () => {
  const frames = new Map()
  let seq = 0,
    n = 0
  globalThis.requestAnimationFrame = (fn) => {
    frames.set(++seq, fn)
    return seq
  }
  globalThis.cancelAnimationFrame = (id) => frames.delete(id)
  try {
    const loop = new GameLoop()
    loop.resume()
    assert.equal(frames.size, 0)
    loop.fixed(() => n++)
    loop.resume()
    assert.equal(frames.size, 1)
    const frame = (now) => {
      const [id, fn] = frames.entries().next().value
      frames.delete(id)
      fn(now)
    }
    frame(1000)
    loop.pause()
    assert.equal(frames.size, 0)
    loop.resume()
    frame(9000)
    assert.equal(n, 2)
    loop.destroy()
    assert.equal(frames.size, 0)
  } finally {
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  }
})
test('clock freezes and cancels repeat and one-shot tasks', async () => {
  const clock = new GameClock()
  let calls = 0
  clock.delay(() => calls++, 10)
  clock.resume()
  clock.pause()
  await wait(25)
  assert.equal(calls, 0)
  clock.resume()
  await wait(25)
  assert.equal(calls, 1)
  clock.every(() => calls++, 5)
  clock.destroy()
  clock.resume()
  await wait(20)
  assert.equal(calls, 1)
})
test('resource cleanup in reverse order also handles late async completion', () => {
  const scope = new ResourceScope(),
    order = []
  scope.own(() => order.push(1))
  scope.own(() => order.push(2))
  scope.destroy()
  scope.destroy()
  scope.own(() => order.push(3))
  assert.ok(scope.signal.aborted)
  assert.deepEqual(order, [2, 1, 3])
})
test('trusted game manifests preserve legacy slots and support hyphenated ids', () => {
  assert.ok(games.length > 0)
  assert.deepEqual(
    games.map((g) => g.order),
    games.map((g) => g.order).sort((a, b) => a - b),
  )
  assert.equal(slots.get('fruit-2-best').type, 'max')
  const game = {
    ...games.find((g) => g.id === 'fruit'),
    slotLabels: {},
    id: 'tiny-world',
    slots: { progress: 'json', best: 'max' },
    difficulty: [1, 2, 3],
  }
  const build = (g) => catalog({ 'games/tiny-world/manifest.json': g })
  assert.equal(build(game).slots.get(slotKey(game.id, 3, 'best')).game, game)
  for (const bad of [
    { id: 'other' },
    { id: 'constructor' },
    { slots: { best: 'json' } },
    { difficulty: [0] },
    { engine: 'unknown' },
  ])
    assert.throws(() => build({ ...game, ...bad }))
})
