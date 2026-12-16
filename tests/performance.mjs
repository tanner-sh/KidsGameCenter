import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { player } from './player.mjs'
const { page, click, close, errors } = await player()
try {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const checkpoints = []
  const sample = async () => {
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
  const titles = ['水果风暴']
  for (let i = 0; i < Number(process.env.SWITCHES || 30); i++) {
    const title = titles[i % titles.length]
    // Avoid retaining remote element handles in the automation driver during heap sampling.
    await page.evaluate(() => document.querySelector('.tile').click())
    await page.waitForFunction(() => !!document.querySelector('.game-host[data-load-ms]'))
    const host = page.locator('.game-host')
    const load = Number(await host.getAttribute('data-load-ms'))
    if (i >= titles.length) loads.push(load)
    if (i === 0) {
      const r = await host.boundingBox()
      await page.mouse.move(40, r.y + r.height / 2)
      await page.mouse.down()
      const before = Date.now()
      await page.mouse.move(980, r.y + r.height / 2)
      await page.waitForFunction(() => document.querySelector('.hud b')?.innerText.includes('80'))
      latency.push(Date.now() - before)
      await page.mouse.up()
      await page.waitForTimeout(3200)
      fps[title] = Number(await host.getAttribute('data-fps'))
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
  console.log('FPS', fps, 'swipe to score ms', latency)
  console.table(checkpoints)
  const last = checkpoints.at(-1)
  assert.ok(last.Nodes < checkpoints[0].Nodes + 100)
  assert.ok(last.JSEventListeners <= checkpoints[0].JSEventListeners + 5)
  assert.deepEqual(errors, [])
} finally {
  await close()
}
