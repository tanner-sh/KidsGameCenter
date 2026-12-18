import assert from 'node:assert/strict'
import { kartSnapshot } from './kart-snapshot.mjs'
import { player } from './player.mjs'
import { validRecord, elapsed, stopwatch } from '../src/games/kart/timeTrial.ts'
const { page, post, id, errors, click, close } = await player(
  process.argv.includes('--webkit') ? 'webkit' : 'chrome',
)
const root = page.locator('.kart')
const stage = async (name) =>
  page.waitForSelector('.kart[data-stage="' + name + '"]', { timeout: 65000 })
const frameMatch = (selector) =>
  page.waitForFunction((selector) => !!document.querySelector(selector), selector)
const trick = () =>
  page.waitForFunction(() => document.querySelector('.kart-tip')?.textContent.includes('特技成功'))
const snap = async (name) => {
  if (process.env.KART_SHOTS)
    await page.screenshot({ path: process.env.KART_SHOTS + '/' + name + '.png' })
}
const at = async (m) =>
  page.waitForFunction((m) => Number(document.querySelector('.kart').dataset.distance) >= m, m, {
    timeout: 55000,
  })
const record = () => kartSnapshot(page, id, 'kart-1-echosky')
async function enter() {
  await click('追影计时')
  await click('去开车')
  await stage('garage')
  await page.waitForSelector('.game-host[data-load-ms]')
}
async function layout(width, height, name) {
  await page.setViewportSize({ width, height })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const clipped = await page.locator('.kart button:visible').evaluateAll((nodes) =>
    nodes
      .filter((el) => {
        const rect = el.getBoundingClientRect()
        return rect.x < 0 || rect.y < 0 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1
      })
      .map((el) => el.innerText),
  )
  assert.deepEqual(clipped, [])
  await snap(name)
}
try {
  await click('进入游戏')
  await page.waitForSelector('[data-game="kart"] .pack-state.cached', { timeout: 30000 })
  await page.addInitScript(() => {
    const frame = requestAnimationFrame
    window.requestAnimationFrame = (cb) => frame((t) => cb(t * 5))
  })
  await page.context().setOffline(true)
  await page.reload()
  await page.getByText('离线游玩').waitFor()
  await snap('lobby')
  await enter()
  await page.locator('.kart-route').click()
  assert.equal(await page.locator('.kart-pages article').count(), 4)
  await layout(390, 844, 'tracks-phone')
  await layout(568, 320, 'tracks-small')
  await layout(1133, 744, 'tracks')
  await page.locator('.kart-pages article button').nth(3).click()
  assert.equal(await root.getAttribute('data-track'), 'sky')
  await snap('sky')
  await click('出发')
  await frameMatch('.kart-drift.now')
  await page.keyboard.press('Space')
  await frameMatch('.kart-count .primed')
  await stage('drive')
  await at(18)
  await snap('stars')
  await at(46)
  assert.equal(await root.getAttribute('data-stars'), '3')
  await snap('ramp')
  await frameMatch('.kart[data-flying=true]')
  await page.keyboard.press('Space')
  await trick()
  await at(81)
  await snap('wings')
  await at(109)
  await click('暂停')
  const paused = await kartSnapshot(page, id, 'kart-1-trial')
  assert.ok(paused.race.trace.length > 150)
  assert.equal(paused.race.cars[0].stunts, 1)
  await click('继续玩')
  await stage('drive')
  await at(217)
  await snap('airfield')
  await at(530)
  await snap('ramp2')
  await stage('result')
  assert.match(await page.locator('.kart-results').innerText(), /第一圈已记录/)
  const run = await record()
  assert.ok(validRecord(run, 'sky', 1))
  assert.match(
    await page.locator('.kart-results').innerText(),
    new RegExp(stopwatch(elapsed(run.trace))),
  )
  await layout(1133, 744, 'record')
  await layout(568, 320, 'record-small')
  await click('旅行册')
  await layout(390, 844, 'book-phone')
  await layout(568, 320, 'book-small')
  await click('返回')
  await click('回大厅')
  await page.reload()
  await page.getByText('离线游玩').waitFor()
  await layout(1133, 744, 'lobby2')
  await enter()
  assert.match(await page.locator('.kart-name').innerText(), /最佳/)
  await click('出发')
  await stage('drive')
  await at(26)
  await page.getByText(/落后 .* 秒/).waitFor()
  await page.locator('.kart-echo').waitFor()
  await snap('ghost')
  await at(150)
  await snap('ghost2')
  await at(204)
  await layout(390, 844, 'echo-phone')
  if ((await root.getAttribute('data-renderer')) === 'three') {
    await page
      .locator('.kart canvas')
      .first()
      .evaluate((c) => c.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
    await click('继续玩')
    await stage('drive')
  }
  assert.equal(await root.getAttribute('data-renderer'), 'canvas')
  await at(319)
  await snap('flight-flat')
  await stage('result')
  assert.match(await page.locator('.kart-results').innerText(), /离个人最佳还差/)
  assert.deepEqual(await record(), run)
  await click('再追一次')
  await stage('drive')
  assert.equal(await root.getAttribute('data-stars'), '0')
  await frameMatch('.kart[data-flying=true]')
  await page.locator('.kart-drift').tap()
  await trick()
  await click('暂停')
  await page.context().setOffline(false)
  await page.waitForFunction((id) => JSON.parse(localStorage['rounds:' + id]).pending.length === 0, id, {
    timeout: 30000,
  })
  const { saves, growth } = await post(page, 'play', { game: 'kart' })
  const remote = saves.find((s) => s.slot === 'kart-1-echosky')
  assert.ok(remote?.value)
  assert.deepEqual(JSON.parse(remote.value), run)
  const stats = growth.find((row) => row.game === 'kart')
  assert.equal(stats.games, 2)
  assert.equal(stats.kart_tricks, 1)
  assert.ok(stats.kart_stars >= 6)
  assert.deepEqual(errors, [])
  console.log(
    'Sky course, countdown, flight, pause, offline personal best, replay, touch fallback and sync OK',
  )
} catch (e) {
  console.error(await page.locator('body').innerText(), errors)
  await snap('failed')
  throw e
} finally {
  await close()
}
