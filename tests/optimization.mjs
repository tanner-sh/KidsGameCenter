import assert from 'node:assert/strict'
import { create } from '../shared/ludo.mjs'
import { player } from './player.mjs'
const { page, click, close, start, errors, id, admin, post } = await player()
const btn = (name) => page.getByRole('button', { name }).first()
const home = async () => {
  await click('回到大厅')
  await page.waitForSelector('.tile')
}
const local = (slot) =>
  page.evaluate((key) => JSON.parse(localStorage[key] || 'null'), 'play-' + id + '-' + slot)
async function swipe(steps = 1, from = 0.02, to = 0.98, at = 0.5) {
  const { x, y, width: w, height: h } = await page.locator('.effect').boundingBox()
  await page.mouse.move(x + w * from, y + h * at)
  await page.mouse.down()
  await page.mouse.move(x + w * to, y + h * at, { steps })
  await page.mouse.up()
}
const roll = async () => {
  await page.locator('.throw-btn').click()
  await page.waitForFunction(
    () => document.querySelector('.throw-btn')?.disabled || document.querySelector('.result-screen'),
  )
}
try {
  const legacy = create({ level: 2, mode: 'coop', theme: 'candy', players: [{ ship: 'ufo' }, {}] })
  delete legacy.size
  await post(page, 'play', { id, saves: [{ slot: 'ludo-1', rev: 0, value: JSON.stringify(legacy) }] })
  await click('进入游戏')
  await page.waitForSelector('.tile')
  for (const steps of [1, 4, 6, 20]) {
    await start()
    await swipe(steps)
    assert.equal(await page.locator('.hud b').first().innerText(), '⭐ 100 分')
    await home()
  }
  assert.equal(await local('fruit-1-freebest'), 100)
  assert.equal(await local('fruit-1-totalbest'), 12)
  await click('果汁小铺')
  await start()
  await swipe()
  await home()
  await start()
  await page.getByText(/已接上进度/).waitFor()
  await swipe()
  for (let i = 0; i < 12 && !(await page.locator('.bunny').count()); i++) {
    await page.waitForTimeout(220)
    await swipe()
  }
  await page.getByText(/做好啦/).waitFor()
  await click('回大厅')
  await click('双人合作')
  await start()
  for (let i = 0; i < 10 && !(await page.locator('.bunny').count()); i++) {
    await swipe(1, 0.03, 0.45)
    if (!(await page.locator('.bunny').count())) await swipe(1, 0.55, 0.97)
    await page.waitForTimeout(240)
  }
  await page.getByText(/做好啦/).waitFor()
  await click('回大厅')
  console.log('Fruit single-stroke scoring, exit, recipe resume and two-sided order OK')
  await page.setViewportSize({ width: 844, height: 390 })
  await click('进入太空站')
  const launch = btn(/发射出发/)
  const visible = async (b) => {
    const r = await b.boundingBox()
    assert.ok(r.y >= 0 && r.y + r.height <= 390)
  }
  await visible(launch)
  assert.equal(await page.locator('.resume-card').count(), 0)
  await btn(/大机长/).click()
  await btn(/继续上次.*经典局/).click()
  await btn('换个玩法').click()
  assert.equal(await btn(/小飞碟/).getAttribute('aria-pressed'), 'true')
  assert.equal(await btn(/糖果土星/).getAttribute('aria-pressed'), 'true')
  await launch.click()
  await click('暂停')
  await page.locator('.veil h2').click()
  await page.keyboard.press('Space')
  await click('继续玩')
  assert.equal(await btn('掷骰子').isEnabled(), true)
  await click('掷骰子')
  await home()
  await click('进入太空站')
  await page.locator('.setup-options').waitFor()
  assert.equal(await page.locator('.resume-card').count(), 0)
  await btn(/大机长/).click()
  await btn(/继续上次.*经典局/).click()
  await page.locator('.space-board').waitFor()
  await home()
  await click('进入太空站')
  await btn(/双人星际接力/).click()
  await launch.click()
  for (let i = 0; i < 5 && !(await btn(/送.*推进/).count()); i++) {
    await click('掷骰子')
    await page.waitForFunction(() => document.querySelector('.space-dice.active:not(:disabled)'))
  }
  await btn(/送.*推进/).click()
  await btn('掷骰子').click()
  await home()
  console.log('Ludo paused keyboard, level-2 save, interrupted animation and relay OK')
  await click('进入霓虹球道')
  await page.locator('.setup-scroll').waitFor()
  await visible(btn(/开始开球/))
  await click('三球训练营')
  await btn(/开始开球/).click()
  const canvas = page.locator('.lane-canvas').first()
  await canvas.waitFor()
  await canvas.evaluate((el) => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
  const box = await canvas.boundingBox()
  await page.mouse.move(box.width / 2, box.y + box.height * 0.8)
  await page.mouse.down()
  await page.mouse.move(box.width / 2, box.y + box.height * 0.4)
  await canvas.dispatchEvent('pointercancel', { pointerId: 1 })
  await page.mouse.up()
  assert.ok(await page.locator('.throw-btn').isEnabled())
  await roll()
  await page.getByText(/第 2 球/).waitFor()
  await home()
  await click('进入霓虹球道')
  await click('三球训练营')
  await btn(/继续上次三球训练营/).click()
  await canvas.waitFor()
  await canvas.evaluate((el) => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
  for (let i = 0; i < 3; i++) await click('向左移动')
  await roll()
  await page.getByText(/第 3 球/).waitFor()
  await roll()
  await page.locator('.result-screen').waitFor()
  assert.equal(await local('bowling-1-trainingbest'), 3)
  assert.equal(await local('bowling-1-best'), null)
  await click('更换球道')
  await click('亲子对战')
  await btn(/开始开球/).click()
  await canvas.waitFor()
  await canvas.evaluate((el) => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
  await roll()
  await page.getByText(/2 号 ·/).waitFor()
  await home()
  await click('进入霓虹球道')
  await click('亲子对战')
  await btn(/继续上次亲子对战/).click()
  await page.getByText(/2 号 ·/).waitFor()
  await home()
  const dashboard = await post(admin, 'dashboard')
  const rows = dashboard.rounds.filter((r) => r.child === id)
  assert.equal(
    rows.filter((r) => r.game === 'fruit').reduce((sum, r) => sum + r.recipes, 0),
    2,
  )
  assert.equal(rows.find((r) => r.game === 'bowling').rolls, 3)
  const kid = dashboard.children.find((c) => c.id === id)
  for (const game of ['fruit', 'ludo', 'bowling']) {
    kid.options[game] = {
      ...kid.options[game],
      competition: false,
      assist: false,
      calm: true,
      fast: true,
    }
  }
  await post(admin, 'child', { id, profile: kid, rev: kid.rev })
  await page.waitForFunction(
    () => ![...document.querySelectorAll('.modes button')].some((b) => b.textContent.includes('60 秒')),
  )
  await click('进入太空站')
  await page.waitForSelector('.ludo-root.calm')
  assert.equal(await btn(/单人冒险/).count(), 0)
  await post(page, 'ludo', { action: 'create', mode: 'race' }, 400)
  await home()
  await click('进入霓虹球道')
  await page.waitForSelector('.bowling-root.calm')
  assert.equal(await btn('亲子对战').count(), 0)
  await home()
  assert.deepEqual(errors, [])
  console.log('Bowling cancellation, 2D practice, family turns, saves and family summary OK')
} finally {
  await close()
}
