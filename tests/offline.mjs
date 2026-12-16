import assert from 'node:assert/strict'
import { player } from './player.mjs'

const { page, click, close, admin, post, errors, id } = await player()
const ctx = page.context()
const grant = () => page.evaluate(() => JSON.parse(localStorage['forest-offline'] || 'null'))
const downloaded = () =>
  page.waitForFunction(() => [...document.querySelectorAll('.pack-state.cached')].length === 3, null, {
    timeout: 30000,
  })
try {
  const device = (await post(admin, 'dashboard')).devices.find((d) => d.child === id)
  assert.equal(device.offlineDays, 1)
  const policy = (days, status = 200) => post(admin, 'device', { ...device, offlineDays: days }, status)
  await policy(6, 400)
  await policy(7)
  await click('进入游戏')
  await downloaded()
  assert.equal((await grant()).days, 7)
  for (const days of [30, -1]) {
    await policy(days)
    await page.waitForFunction((n) => JSON.parse(localStorage['forest-offline']).days === n, days)
  }
  assert.equal((await grant()).until, null)

  // 模拟构建后资源改名，仅凭旧缓存即可离线恢复对应文件。
  await page.evaluate(async () => {
    const cache = await caches.open('forest-packs-v2')
    const packs = await (await fetch('/packs.json')).json()
    const path = packs.bowling.files[0].url
    await cache.put('/assets/old-bowling.js', await cache.match(path))
    await cache.delete(path)
  })
  await ctx.setOffline(true)
  await page.reload()
  await downloaded()
  await page.getByText('离线游玩').waitFor()
  await click('进入霓虹球道')
  await page.getByText('挑选能量球皮肤').waitFor()
  await click('回到大厅')

  // 离线冷启动仍执行休息和每日额度，两个月的离线用量分批补传。
  await page.addInitScript(() => {
    if (sessionStorage.fixture) {
      const [key, profile] = JSON.parse(sessionStorage.fixture)
      localStorage[key] = JSON.stringify(profile)
      delete sessionStorage.fixture
    }
  })
  await page.evaluate(() => {
    const { device, id } = JSON.parse(localStorage['forest-offline'])
    const key = 'forest:' + device + ':' + id
    const p = JSON.parse(localStorage[key])
    p.breakUntil = Date.now() + 60000
    sessionStorage.fixture = JSON.stringify([key, p])
  })
  await page.reload()
  await page.getByText(/再休息/).waitFor()
  await page.evaluate(() => {
    const { device, id } = JSON.parse(localStorage['forest-offline'])
    const key = 'forest:' + device + ':' + id
    const p = JSON.parse(localStorage[key])
    p.breakUntil = 0
    for (let i = 0; i < 60; i++) {
      const date = new Date(Date.now() + 8 * 3600000 - i * 86400000)
        .toISOString()
        .slice(0, 10)
        .split('-')
        .map(Number)
        .join('-')
      p.usage[date] = { bowling: i ? 3 : 3600 }
    }
    sessionStorage.fixture = JSON.stringify([key, p])
  })
  await page.reload()
  await page.getByText('今天的游戏时间用完啦').waitFor()
  const secondBatch = page.waitForResponse((res) => {
    if (!res.url().endsWith('/api/play') || !res.ok()) return false
    return Object.keys(res.request().postDataJSON().usage || {}).length === 20
  })
  await ctx.setOffline(false)
  await secondBatch
  await page.waitForFunction(() => {
    const { device, id } = JSON.parse(localStorage['forest-offline'])
    return Object.keys(JSON.parse(localStorage['forest:' + device + ':' + id]).usage).length <= 36
  })
  const dashboard = await post(admin, 'dashboard', {
    start: new Date(Date.now() - 61 * 86400000).toISOString().slice(0, 10),
    end: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  })
  assert.equal(dashboard.usage.filter((r) => r.game === 'bowling').length, 60)
  await policy(0)
  await page.waitForFunction(() => !localStorage['forest-offline'])
  await ctx.setOffline(true)
  await page.reload()
  await page.getByText(/请联网验证设备/).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Automatic downloads, offline policies, asset reuse, limits, history sync and revocation OK',
  )
} finally {
  await close()
}
