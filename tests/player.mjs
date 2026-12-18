import { chromium, webkit } from 'playwright'
import { fixture } from './fixture.mjs'
export async function player(engine = 'chrome') {
  const f = await fixture()
  const browser =
    engine === 'webkit'
      ? await webkit.launch()
      : await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  const context = await browser.newContext({ viewport: { width: 1133, height: 744 }, hasTouch: true })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('net::')) console.error(m.text().slice(0, 180))
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  async function close() {
    f.server.kill()
    await browser.close()
  }
  try {
    await f.post(page, 'setup', { name: 'admin', code: f.code, password: f.password })
    await page.goto(f.url + 'parent')
    await click('添加第一个孩子')
    await click('保存档案')
    await page
      .getByText(/已保存/)
      .first()
      .waitFor()
    const {
      children: [{ id }],
    } = await f.post(page, 'dashboard')
    const admin = await browser.newPage()
    await f.post(admin, 'login', { name: 'admin', password: f.password })
    await f.pair(admin, page, id)
    async function start() {
      await page.locator('[data-game="fruit"] .tile').click()
      await page.waitForSelector('.game-host[data-load-ms]')
    }
    return { ...f, admin, id, page, close, errors, click, start }
  } catch (e) {
    await close()
    throw e
  }
}
