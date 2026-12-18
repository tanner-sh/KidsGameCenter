import assert from 'node:assert/strict'
import { player } from './player.mjs'
import { games } from '../backend/catalog.mjs'
import { readFileSync } from 'node:fs'
const packs = JSON.parse(readFileSync('dist/packs.json'))
const { page, click, close, errors, start, post, id } = await player()
const names = (id) => packs[id].files.map((f) => '/__forest/' + f.hash)
const cache = () =>
  page.evaluate(async () =>
    (await (await caches.open('forest-games-v3')).keys()).map((r) => new URL(r.url).pathname),
  )
try {
  await click('设备')
  await page.getByText('森林游乐园更新记录').click()
  await page.locator('.release-info li').first().waitFor()
  await page.getByText('逐款管理').click()
  for (const game of games) {
    const row = page.locator('[data-version-game="' + game.id + '"]')
    assert.ok((await row.locator('.line').innerText()).includes('本机 v' + game.version))
    await row.locator('summary').click()
    await row.locator('li').first().waitFor()
    await row.locator('summary').click()
  }
  const manage = (name, button) =>
    page.locator('details .line').filter({ hasText: name }).getByRole('button', { name: button })
  const download = async (name) => {
    await manage(name, '下载').click()
    await manage(name, '清除缓存').waitFor()
  }
  assert.deepEqual(Object.keys(packs).sort(), games.map((g) => g.id).sort())
  await download('水果风暴')
  await manage('水果风暴', '清除缓存').click()
  await manage('水果风暴', '下载').waitFor()
  assert.deepEqual(await cache(), [])
  await download('水果风暴')
  assert.deepEqual((await cache()).sort(), names('fruit').sort())
  await page.evaluate(
    async (url) => (await caches.open('forest-games-v3')).put(url, new Response('corrupt')),
    names('fruit')[0],
  )
  await page.reload()
  await click('设备')
  await page.getByText('逐款管理').click()
  await page.getByText(/已校验 0 款/).waitFor()
  await click('全部下载')
  await page.getByText('游戏已全部下载到本机').waitFor()
  await page.getByText(new RegExp('已校验 ' + games.filter((g) => g.offline).length + ' 款')).waitFor()
  console.log('single pack, cache deletion, hash recovery and bulk download OK')
  await page.evaluate((id) => localStorage.setItem('play-' + id + '-retired-1-best', '31'), id)
  await click('进入游戏')
  await page.waitForSelector('.tile')
  assert.equal(
    await page.evaluate((id) => localStorage.getItem('play-' + id + '-retired-1-best'), id),
    '31',
  )
  await post(page, 'play', { id, saves: [{ slot: 'unknown-1', rev: 0, value: '1' }] }, 400)
  await post(page, 'play', { id, saves: [{ slot: 'fruit-9-best', rev: 0, value: '1' }] }, 400)
  await page.context().setOffline(true)
  await page.reload()
  await page.waitForSelector('.tile')
  await start()
  await page.waitForSelector('.effect')
  await page
    .locator('.fruit')
    .evaluate((el) => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
  const swipe = async () => {
    const r = await page.locator('.effect').boundingBox()
    await page.mouse.move(10, r.y + r.height / 2)
    await page.mouse.down()
    await page.mouse.move(r.width - 10, r.y + r.height / 2)
    await page.mouse.up()
    await page.getByText('⭐ 100 分', { exact: true }).waitFor()
  }
  await swipe()
  await click('暂停')
  await click('继续玩')
  await click('暂停')
  await click('重新开始')
  await page.getByText('⭐ 0 分', { exact: true }).waitFor()
  await swipe()
  await click('收获结算')
  await page.getByText(/最高 3 连切/).waitFor()
  await click('再玩一局')
  await click('回到大厅')
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const c = document.createElement('canvas')
      c.width = 640
      c.height = 480
      const s = c.captureStream(20)
      window.track = s.getVideoTracks()[0]
      const timer = setInterval(() => {
        if (window.track.readyState === 'ended') clearInterval(timer)
        c.getContext('2d').fillRect(0, 0, 640, 480)
      }, 50)
      return s
    }
  })
  await click('隔空切切')
  await page.getByText(/请张开小手/).waitFor()
  await click('暂停')
  await page.waitForFunction(() => window.track.readyState === 'ended')
  await click('继续玩')
  await page.getByText(/请张开小手/).waitFor()
  await click('切换触屏')
  await page.waitForFunction(() => window.track.readyState === 'ended')
  await click('回到大厅')
  await page.context().setOffline(false)
  await page.waitForFunction(async () => {
    const r = await fetch('/api/play', { method: 'POST', headers: { 'X-Forest': '1' }, body: '{}' })
    return (await r.json()).saves?.some((s) => s.slot === 'fruit-1-best' && s.value === '100')
  })
  assert.deepEqual(errors, [])
  console.log('offline launch, pause, restart, reconnect and score upload OK')
} finally {
  await close()
}
