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
  }
  const label = (name) => page.getByLabel(name, { exact: true }).first()
  await label('语音').tap()
  assert.equal(await label('语音').getAttribute('aria-pressed'), 'false')
  await label('语音').tap()
  await page.getByText('60 秒挑战').tap()
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start
    window.voices = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.duration > 1) window.voices.push(this.buffer.duration)
      return start.apply(this, args)
    }
  })
  await page.getByRole('button', { name: '触屏切切' }).tap()
  await page.waitForFunction(() => window.voices.some((n) => n > 2.7 && n < 3))
  await page.waitForSelector('.game-host[data-engine="three"]')
  const r = await page.locator('.effect').boundingBox()
  await page.mouse.move(10, r.y + r.height / 2)
  await page.mouse.down()
  await page.mouse.move(r.width - 10, r.y + r.height / 2)
  await page.mouse.up()
  await page.getByText('⭐ 100 分').waitFor()
  await page.getByText('59 秒').waitFor()
  await label('暂停').tap()
  await page.getByText('继续玩').tap()
  await label('回到大厅').tap()
  await page.evaluate(
    () =>
      (navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Denied', 'NotAllowedError')
      }),
  )
  await page.locator('.air').tap()
  await page.getByText('未获得摄像头权限').waitFor()
  await label('回到大厅').tap()
  const child = (await post(parent, 'dashboard')).children[0]
  await post(parent, 'child', { id: child.id, rev: child.rev, profile: { ...child, camera: false } })
  await page.locator('.air').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log('layout, voice, challenge, swipe, camera fallback and parent permissions OK')
} finally {
  server.kill()
  await b.close()
}
