// Use KART_SOAK_SECONDS=600 for a full thermal run. Never speed up the game clock here.
import assert from 'node:assert/strict'
import { player } from './player.mjs'
import { kartSnapshot } from './kart-snapshot.mjs'
import { newRace } from '../src/games/kart/race.ts'
import { courses } from '../src/games/kart/track.ts'
const duration = Number(process.env.KART_SOAK_SECONDS || 0)
const { page, click, close, admin, post, id, errors } = await player()
try {
  const profile = (await post(admin, 'dashboard')).children.find((p) => p.id === id)
  profile.options.kart = { ...profile.options.kart, level: 2, competition: true }
  await post(admin, 'child', { id, rev: profile.rev, profile })
  await page.setViewportSize({ width: 844, height: 390 })
  await click('进入游戏')
  await click('车队竞速')
  await click('去开车')
  const root = page.locator('.kart')
  await page.waitForSelector('.game-host[data-load-ms]')
  assert.equal(await root.getAttribute('data-renderer'), 'three')
  const choose = async (index) => {
    await page.locator('.kart-route').click()
    await page.locator('.kart-pages article button').nth(index).click()
    await page.locator('.kart-go').waitFor()
  }
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  async function memory() {
    await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    return Object.fromEntries(
      metrics
        .filter((m) => ['Nodes', 'JSEventListeners', 'JSHeapUsedSize'].includes(m.name))
        .map((m) => [m.name, m.value]),
    )
  }
  let first
  for (let i = 0; i < 12; i++) {
    await choose((i + 1) % 4)
    if (i === 3) first = await memory()
  }
  const end = await memory()
  console.log('Kart after 4 and 12 course changes', first, end)
  assert.ok(end.Nodes < first.Nodes + 100 && end.JSEventListeners <= first.JSEventListeners + 8)
  let runningTime = 0
  for (let n = 0; n < 4 || runningTime < duration; n++) {
    const course = [1, 2, 3, 0][n % 4]
    await choose(course)
    await click('出发')
    await page.waitForSelector('.kart[data-stage=drive]', { timeout: 30000 })
    const stats = await page.evaluate(
      async ({ full, course, length }) => {
        const root = document.querySelector('.kart')
        const host = document.querySelector('.game-host')
        const fps = [],
          tiers = [],
          samples = []
        let slow = 0,
          frames = 0
        const start = performance.now()
        let last = start,
          sec = start
        const limit = full ? Infinity : course === 1 ? 604 : 80
        while (root.dataset.stage === 'drive' && Number(root.dataset.distance) < limit) {
          await new Promise(requestAnimationFrame)
          const now = performance.now()
          if (now - last > 50) slow++
          last = now
          frames++
          if (now - sec > 1000) {
            sec = now
            const speed = Number(host.dataset.fps)
            if (speed) fps.push(speed)
            tiers.push(host.dataset.quality)
            if (
              Number(root.dataset.distance) % length > 505 &&
              Number(root.dataset.distance) % length < 605
            )
              samples.push(speed)
          }
          if (now - start > 240000) throw Error('Race stalled')
        }
        fps.sort((a, b) => a - b)
        return {
          course: root.dataset.track,
          elapsed: (last - start) / 1000,
          fpsMedian: fps[Math.floor(fps.length / 2)],
          min: fps[0],
          tiers: [...new Set(tiers)],
          lighthouse: course === 1 ? samples : undefined,
          slow,
          frames,
        }
      },
      { full: !!duration, course, length: courses.bay.length },
    )
    runningTime += stats.elapsed
    console.log(stats)
    assert.ok(stats.fpsMedian > 0 && stats.frames > 0)
    if (course === 1) assert.ok(stats.lighthouse.length)
    assert.equal(await root.getAttribute('data-renderer'), 'three')
    if (duration) await click('换车')
    else {
      await click('暂停')
      await click('重新开始')
      await click('放弃并重开')
      await page.waitForSelector('.kart[data-stage=garage]')
    }
  }
  // An isolated saved grid puts both opponents inside their release window, a few metres
  // ahead on opposite ribbons. Measure real frames and read back their gate results.
  await page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
  await page.waitForSelector('[data-game="kart"] .pack-state.cached', { timeout: 30000 })
  await page.context().setOffline(true)
  await page.reload()
  await page.getByText('离线游玩').waitFor()
  const race = newRace({ race: true, level: 2, assist: true, splash: true, track: 'bay' }, 0, 173)
  const gate = courses.bay.gates[2]
  race.ticks = 1670
  for (const car of race.cars) {
    const pair = car.id === 1 || car.id === 2
    Object.assign(car, { s: gate.s - (pair ? 6 : car.id ? 21 : 14), check: 3, speed: 20 })
    if (pair) Object.assign(car, { x: gate.bands[car.id - 1].x, link: 30, dash: 26 })
  }
  await kartSnapshot(page, id, 'kart-2', {
    race,
    id: 'two-at-lighthouse',
    mode: 'race',
    seconds: 27,
    legs: [],
    waiting: false,
  })
  await click('车队竞速')
  await click('去开车')
  await click('继续比赛')
  await page.waitForSelector('.kart[data-stage=drive]')
  const linked = await page.evaluate(async () => {
    const start = performance.now()
    let frames = 0
    while (performance.now() - start < 1350) {
      await new Promise(requestAnimationFrame)
      frames++
    }
    return Math.round((1000 * frames) / (performance.now() - start))
  })
  await click('暂停')
  const cars = (await kartSnapshot(page, id, 'kart-2')).race.cars.slice(1, 3)
  assert.deepEqual(
    cars.map((c) => [c.chains, c.chainMask]),
    [
      [1, 4],
      [1, 4],
    ],
  )
  assert.equal(await root.getAttribute('data-renderer'), 'three')
  console.log('Two simultaneous lighthouse links, frame rate', linked)
  assert.deepEqual(errors, [])
} finally {
  await close()
}
