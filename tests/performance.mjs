import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { player } from './player.mjs'
const { page, click, close, errors } = await player()
try {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const checkpoints = []
  const sample = async () => {
    // Let the last frame and audio callbacks release their DOM references.
    await page.waitForTimeout(550)
    await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    checkpoints.push(
      Object.fromEntries(
        metrics
          .filter((x) => ['JSHeapUsedSize', 'Nodes', 'JSEventListeners'].includes(x.name))
          .map((x) => [x.name, x.value]),
      ),
    )
  }
  await click('进入游戏')
  await page.waitForSelector('.tile')
  const packs = JSON.parse(readFileSync('dist/packs.json'))
  const files = new Set(Object.values(packs).flatMap((p) => p.files.map((f) => f.url)))
  const lobby = await page.evaluate(() => ({
    ms: Math.round(performance.now()),
    urls: performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname),
  }))
  assert.deepEqual(
    lobby.urls.filter((x) => files.has(x)),
    [],
  )
  console.log('Lobby (ms)', lobby.ms)
  const loads = [],
    fps = {},
    latency = []
  const titles = ['水果风暴', '太空飞行棋', '星际保龄球']
  for (let i = 0; i < Number(process.env.SWITCHES || 30); i++) {
    const title = titles[i % titles.length]
    // Avoid retaining remote element handles in the automation driver during heap sampling.
    const index = i % titles.length
    await page.evaluate((n) => document.querySelectorAll('.tile')[n].click(), index)
    await page.waitForFunction(() => !!document.querySelector('.game-host[data-load-ms]'))
    const host = page.locator('.game-host')
    const load = Number(await host.getAttribute('data-load-ms'))
    if (i >= titles.length) loads.push(load)
    if (index) {
      const selector = index === 1 ? '.setup-shell>.launch-btn' : '.setup-foot .launch-btn'
      await page.evaluate((sel) => document.querySelector(sel).click(), selector)
      await page.waitForFunction(
        (sel) => !!document.querySelector(sel),
        index === 1 ? '.space-dice' : '.throw-btn',
      )
    }
    if (i < titles.length) {
      const sample = await page.evaluate(async (n) => {
        const frame = () => new Promise(requestAnimationFrame)
        const target = document.querySelector(['.effect', '.space-dice', '.throw-btn'][n])
        await frame()
        const box = target.getBoundingClientRect()
        const pointer = (type, x) =>
          target.dispatchEvent(
            new PointerEvent(type, {
              clientX: x,
              clientY: box.top + box.height / 2,
              pointerId: 1,
              buttons: 1,
              bubbles: true,
            }),
          )
        if (n === 0) pointer('pointerdown', 40)
        const t = performance.now()
        if (n === 0) {
          pointer('pointermove', 980)
          pointer('pointerup', 980)
        } else target.click()
        await frame()
        const latency = Math.round(performance.now() - t)
        const reacted =
          n === 0 ? document.querySelector('.hud b')?.innerText === '⭐ 100 分' : target.disabled
        let last = performance.now(),
          frames = 0,
          slow = 0
        const start = last
        while (last - start < 3500) {
          await frame()
          const time = performance.now()
          if (time - last > 50) slow++
          frames++
          last = time
        }
        return { latency, reacted, fps: Math.round((1000 * frames) / (last - start)), slow }
      }, index)
      assert.ok(sample.reacted, title)
      latency.push(sample.latency)
      fps[title] = { ...sample, gameLoop: Number(await host.getAttribute('data-fps')) || 'DOM' }
    }
    await page.evaluate(() => document.querySelector('button[aria-label="回到大厅"]').click())
    await page.waitForFunction(() => !!document.querySelector('.tile'))
    assert.equal(await host.count(), 0)
    if (i % 6 === 5) await sample()
  }
  console.log(
    'Warm init ms (median, max)',
    loads.sort((a, b) => a - b)[Math.floor(loads.length / 2)],
    Math.max(...loads),
  )
  console.log('FPS', fps, 'input to next frame ms', latency)
  console.table(checkpoints)
  const last = checkpoints.at(-1)
  assert.ok(last.Nodes < checkpoints[0].Nodes + 100)
  assert.ok(last.JSEventListeners <= checkpoints[0].JSEventListeners + 5)
  assert.deepEqual(errors, [])
} finally {
  await close()
}
