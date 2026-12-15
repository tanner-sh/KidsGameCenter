import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
const b = process.env.WEBKIT
  ? await webkit.launch()
  : await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
import { fixture } from './fixture.mjs'
const { server, url, post, password, code, pair } = await fixture()
const parent = await b.newPage()
await post(parent, 'setup', { name: 'admin', code, password })
const page = await b.newPage({ viewport: { width: 1133, height: 744 }, hasTouch: true })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(5000)
try {
  await parent.goto(url + 'parent')
  await parent.getByText('添加第一个孩子').click()
  await parent.getByText('保存档案').click()
  await parent.getByText('已保存', { exact: false }).first().waitFor()
  const { children } = await post(parent, 'dashboard')
  await pair(parent, page, children[0].id)
  await page.goto(url)
  for (const [width, height] of [
    [744, 1133],
    [1024, 1366],
    [1366, 1024],
    [1133, 744],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForSelector('.tile')
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    await page.screenshot({ path: '/tmp/forest-' + width + '.png' })
  }
  const label = (name) => page.getByLabel(name, { exact: true }).first()
  await label('声音').tap()
  await label('收藏戳泡泡').tap()
  await page.getByText('收藏', { exact: true }).tap()
  assert.equal(await page.locator('.tile').count(), 1)
  await page.getByText('全部游戏').tap()
  for (const el of await page.locator('.tile').all()) {
    const title = await el.textContent()
    await el.tap()
    await page.waitForSelector('.stage > *')
    await page.getByText('正在打开…').waitFor({ state: 'hidden' })
    assert.equal(await page.getByText('请联网下载游戏后重试').count(), 0)
    await page.waitForTimeout(180)
    if (title.includes('涂鸦')) {
      const canvas = page.locator('.stage canvas')
      await canvas.tap()
      await page.waitForTimeout(100)
      await label('回到大厅').tap()
      await el.tap()
      await page.waitForFunction(() => {
        const c = document.querySelector('.stage canvas')
        return c?.getContext('2d').getImageData(900, 550, 1, 1).data[3] > 0
      })
    }
    if (title.includes('切水果')) {
      const field = await page.locator('.orchard').boundingBox()
      const y = field.y + (field.height * 310) / 600
      await page.mouse.move(field.x + 10, y)
      await page.mouse.down()
      await page.mouse.move(field.x + field.width - 10, y)
      await page.mouse.up()
      await page.getByText('⭐ 6 分', { exact: true }).waitFor()
      await label('暂停').tap()
      const remaining = await page.locator('.hud span').last().textContent()
      await page.waitForTimeout(1100)
      assert.equal(await page.locator('.hud span').last().textContent(), remaining)
      await page.getByText('继续玩').tap()
    }
    if (title.includes('双人')) {
      await label('左边星星').tap()
      await label('右边星星').tap()
      assert.equal(await page.getByText('1 / 10', { exact: true }).count(), 2)
    }
    if (title.includes('立体积木')) {
      await page.locator('.stage canvas,.squares button').first().tap()
    }
    if (title.includes('数苹果')) {
      const n = await page.locator('.question svg').count()
      await page
        .locator('.options button')
        .nth(n - 1)
        .tap()
      await page.locator('.question.win').waitFor()
    }
    if (title.includes('戳泡泡')) {
      await label('泡泡').tap({ force: true })
      assert.match(await page.locator('.points').textContent(), /1/)
    }
    await label('暂停').tap()
    await page.getByText('继续玩').tap()
    await label('回到大厅').tap()
    console.log('ok', title)
  }
  await post(parent, 'pause-all', { paused: true })
  await page.getByText('家长暂停了游戏').waitFor()
  assert.deepEqual(errors, [])
} finally {
  server.kill()
  await b.close()
}
