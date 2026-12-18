import assert from 'node:assert/strict'
import { kartSnapshot } from './kart-snapshot.mjs'
import { player } from './player.mjs'
import { newRace, cruise, tick } from '../src/games/kart/race.ts'

const { page, post, admin, id, errors, click, close } = await player(
  process.argv.includes('--webkit') ? 'webkit' : 'chrome',
)
const root = page.locator('.kart')
const stage = async (name) =>
  page.waitForSelector('.kart[data-stage="' + name + '"]', { timeout: 65000 })
const goHome = () => page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
const enter = async (name) => {
  await click(name)
  await click('去开车')
  await stage('garage')
  await page.waitForSelector('.game-host[data-load-ms]')
}
const snap = async (name) => {
  if (process.env.KART_SHOTS)
    await page.screenshot({ path: process.env.KART_SHOTS + '/' + name + '.png' })
}
const at = async (m, name) => {
  if (!process.env.KART_SHOTS) return
  await page.waitForFunction((m) => Number(document.querySelector('.kart').dataset.distance) >= m, m, {
    timeout: 50000,
  })
  await snap(name)
}
async function select(n) {
  await page.locator('.kart-route').click()
  await page.locator('.kart-pages article button').nth(n).click()
}
const assertTrack = async (name) => assert.equal(await root.getAttribute('data-track'), name)
async function checkVisible() {
  const clipped = await page.locator('.kart button:visible').evaluateAll((nodes) =>
    nodes
      .filter((b) => {
        const r = b.getBoundingClientRect()
        return r.x < 0 || r.y < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1
      })
      .map((b) => b.textContent),
  )
  assert.deepEqual(clipped, [])
}
const pending = () =>
  page.evaluate(
    (id) =>
      JSON.parse(localStorage['rounds:' + id] || '{"pending":[]}').pending.filter(
        (row) => row.game === 'kart',
      ),
    id,
  )
try {
  await click('进入游戏')
  await page.waitForSelector('[data-game="kart"] .pack-state.cached', { timeout: 30000 })
  await page.addInitScript(() => {
    const frame = requestAnimationFrame
    window.requestAnimationFrame = (cb) => frame((t) => cb(t * 6))
  })
  await page.context().setOffline(true)
  await page.reload()
  await page.getByText('离线游玩').waitFor()
  await page.setViewportSize({ width: 844, height: 390 })
  await enter('三站风铃杯')
  await assertTrack('valley')
  await click('出发')
  await at(182, 'creek')
  await stage('between')
  await assertTrack('bay')
  assert.equal((await pending()).length, 0)
  await page.setViewportSize({ width: 568, height: 320 })
  await checkVisible()
  assert.equal(await page.locator('.kart-results-gates span').count(), 3)
  await snap('cup1')
  await click('保存并回大厅')
  await page.reload()
  await page.getByText('离线游玩').waitFor()
  await enter('三站风铃杯')
  await click('继续比赛')
  await stage('between')
  await assertTrack('bay')
  await page.setViewportSize({ width: 1133, height: 744 })
  await page.locator('.kart-results .kart-go').click()
  await at(113, 'bay1')
  await at(340, 'bay2')
  await at(525, 'bay3')
  await stage('between')
  await assertTrack('grove')
  await page.locator('.kart-results .kart-go').click()
  await at(90, 'grove1')
  await at(326, 'grove2')
  await at(663, 'grove3')
  await stage('result')
  await snap('cup3')
  assert.equal(await page.locator('.kart-points span').count(), 4)
  await page.setViewportSize({ width: 390, height: 844 })
  await checkVisible()
  assert.ok(await page.locator('.kart-points').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await page.setViewportSize({ width: 1133, height: 744 })
  assert.equal((await pending())[0].kart_laps, 3)
  await click('旅行册')
  await snap('bookcup')
  assert.equal(await page.locator('.kart-pages .visited').count(), 3)
  await click('返回')
  await click('回大厅')
  await enter('亲子接力')
  await select(1)
  await assertTrack('bay')
  await click('出发')
  await stage('between')
  await click('暂停')
  await click('继续玩')
  await stage('between')
  await snap('relay')
  await click('保存并回大厅')
  await enter('亲子接力')
  await click('继续比赛')
  await stage('between')
  await page.setViewportSize({ width: 390, height: 844 })
  await checkVisible()
  await click('家长准备好了')
  await stage('drive')
  if ((await root.getAttribute('data-renderer')) === 'three') {
    await page
      .locator('.kart canvas')
      .first()
      .evaluate((canvas) => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
    await click('继续玩')
  }
  assert.equal(await root.getAttribute('data-renderer'), 'canvas')
  await at(543, 'bayflat')
  await stage('result')
  await snap('relayfinal')
  assert.equal(await page.locator('.kart-relay span').count(), 2)
  assert.equal((await pending())[1].kart_laps, 1)
  await click('回大厅')
  // Emulate a legacy snapshot as it was serialized before tracks and season modes existed.
  const old = newRace({ level: 1, race: false, assist: true, splash: true }, 1, 17)
  for (let i = 0; i < 1380; i++) tick(old, cruise)
  old.version = 1
  for (const k of ['sprint', 'track', 'pace', 'notes']) delete old[k]
  const put = (value) => kartSnapshot(page, id, 'kart-1-practice', value, 1)
  await put({ id: 'legacy-valley', seconds: 23, race: old })
  await enter('兜风练习')
  await click('继续比赛')
  await stage('drive')
  await assertTrack('valley')
  // React to the same release prompt as the player. Handle both keys in-frame
  // because the simulator is running at six times normal speed in this test.
  const prompt = await page.evaluate(async () => {
    const root = document.querySelector('.kart')
    const distance = () => Number(root.dataset.distance)
    const press = (type) => {
      for (const code of ['ArrowLeft', 'Space'])
        window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }))
    }
    while (distance() < 582 && root.dataset.stage === 'drive') await new Promise(requestAnimationFrame)
    press('keydown')
    while (
      distance() < 600 &&
      root.dataset.stage === 'drive' &&
      !root.querySelector('.kart-charge.full')
    )
      await new Promise(requestAnimationFrame)
    const cue = root.querySelector('.kart-tip')?.textContent
    press('keyup')
    return cue
  })
  assert.equal(prompt, '松手！')
  await page.waitForSelector('.kart-speed [aria-label="接风"]')
  await snap('linked')
  await stage('result')
  assert.match(await page.locator('.kart-stats').innerText(), /3 \/ 3/)
  assert.equal(await page.locator('.kart-results-gates .second').count(), 1)
  await snap('triple')
  await click('旅行册')
  await click('松果溪谷车贴')
  await click('松果溪谷围巾')
  await snap('dressed')
  await click('返回')
  await click('换车')
  await goHome()
  await enter('兜风练习')
  await page.locator('.kart-album').click()
  assert.equal(await page.locator('[aria-label="松果溪谷车贴"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('[aria-label="松果溪谷围巾"]').getAttribute('aria-pressed'), 'true')
  await click('返回')
  await goHome()
  const rows = await pending()
  assert.equal(new Set(rows.map((row) => row.id)).size, 3)
  assert.equal(rows.at(-1).id, 'legacy-valley')
  await page.context().setOffline(false)
  await page.waitForFunction((id) => JSON.parse(localStorage['rounds:' + id]).pending.length === 0, id, {
    timeout: 30000,
  })
  const dashboard = await post(admin, 'dashboard')
  const rounds = dashboard.rounds.filter((row) => row.game === 'kart' && row.child === id)
  assert.equal(
    rounds.reduce((sum, row) => sum + row.games, 0),
    3,
  )
  const profile = dashboard.children.find((p) => p.id === id)
  profile.options.kart = { ...profile.options.kart, competition: false }
  await post(admin, 'child', { id, rev: profile.rev, profile })
  for (const name of ['车队竞速', '三站风铃杯', '追影计时'])
    await page.getByText(name, { exact: true }).waitFor({ state: 'detached' })
  await page.getByText('亲子接力', { exact: true }).waitFor()
  await page.context().setOffline(true)
  await put({ id: 'future', race: { version: 98 } })
  await click('兜风练习')
  await click('去开车')
  await stage('protected')
  assert.equal(await page.locator('.kart-continue').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Kart tour: offline cup, relay handoff, upgrade, outfits, protected saves, family controls and sync OK',
  )
} catch (e) {
  console.error(await page.locator('body').innerText(), errors)
  throw e
} finally {
  await close()
}
