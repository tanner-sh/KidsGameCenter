import assert from 'node:assert/strict'
import { player } from './player.mjs'

const { page, close, click, admin, id, post, errors } = await player()
const game = page.locator('.kart')
const phase = (stage) => page.waitForSelector('.kart[data-stage="' + stage + '"]', { timeout: 35000 })
const frames = (n) =>
  page.evaluate(async (n) => {
    while (n-- > 0) await new Promise(requestAnimationFrame)
  }, n)
const distance = async () => Number(await game.getAttribute('data-distance'))
const pad = async (key, amount = 1, slot = 1) => {
  await page.evaluate(
    ({ key, amount, slot }) => {
      const button = window.pads[slot].buttons[key]
      button.pressed = amount > 0.5
      button.value = amount
    },
    { key, amount, slot },
  )
  await frames(2)
}
const press = async (key) => {
  await pad(key)
  await pad(key, 0)
}
const connect = async (on, slot = 1, mapping = 'standard') => {
  await page.evaluate(
    ({ on, slot, mapping }) => {
      window.pads[slot] = on
        ? {
            id: 'Test Xbox ' + slot,
            index: slot,
            axes: [0, 0, 0, 0],
            mapping,
            connected: true,
            buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
          }
        : null
    },
    { on, slot, mapping },
  )
  await frames(3)
}
const saved = (slot) =>
  page.evaluate(
    async (key) => {
      const db = await new Promise((ok, fail) => {
        const req = indexedDB.open('keyval-store')
        req.onsuccess = () => ok(req.result)
        req.onerror = fail
      })
      try {
        return await new Promise((ok, fail) => {
          const req = db.transaction('keyval').objectStore('keyval').get(key)
          req.onsuccess = () => ok(req.result)
          req.onerror = fail
        })
      } finally {
        db.close()
      }
    },
    'play-' + id + '-' + slot,
  )
const bounds = async (selector) => {
  const b = await page.locator(selector).boundingBox()
  const { width, height } = page.viewportSize()
  assert.ok(
    b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width + 1 && b.y + b.height <= height + 1,
    selector + ' ' + JSON.stringify(b),
  )
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
try {
  await click('进入游戏')
  await page.waitForSelector('[data-game="kart"] .pack-state.cached', { timeout: 30000 })
  await page.addInitScript(() => {
    window.pads = [null, null, null]
    Object.defineProperty(navigator, 'getGamepads', { value: () => window.pads, configurable: true })
    // Accelerate only the simulation in this test; the host's daily budget stays on wall time.
    const raf = requestAnimationFrame
    window.requestAnimationFrame = (cb) => raf((t) => cb(t * 6))
  })
  await page.context().setOffline(true)
  await page.reload()
  await page.getByText('离线游玩').waitFor()
  await connect(true, 1, '')
  await pad(0)
  assert.equal(await page.locator('body.using-pad').count(), 0)
  await connect(true)
  await press(0)
  assert.equal(await page.locator('[data-game="kart"] .tile:focus').count(), 1)
  await press(14)
  await press(0)
  await press(15)
  await press(0)
  await phase('garage')
  await page.waitForSelector('.game-host[data-load-ms]')
  assert.equal(await game.getAttribute('data-renderer'), 'three')
  assert.equal(await game.getAttribute('data-device'), 'gamepad')
  assert.match(await page.locator('.kart-place').innerText(), /2 圈/)
  await press(15)
  assert.equal(await game.getAttribute('data-driver'), '1')
  await press(13)
  await press(0)
  assert.equal(await page.locator('.kart-pedal').getAttribute('aria-pressed'), 'true')
  await press(12)
  await press(0)
  await phase('drive')
  await frames(8)
  assert.equal(await distance(), -6)
  await pad(7)
  await frames(21)
  assert.ok((await distance()) > 0)
  await pad(6)
  await frames(15)
  assert.equal(await page.locator('.kart-speed b').innerText(), '0')
  await pad(6, 0)
  await pad(7, 0)
  await press(9)
  await page.getByText('休息一下').waitFor()
  const frozen = await distance()
  await frames(5)
  assert.equal(await distance(), frozen)
  await press(15)
  assert.equal(await page.locator('[aria-label="重新开始"]:focus').count(), 1)
  await press(9)
  await phase('drive')
  await connect(true, 2)
  await connect(false, 2)
  assert.equal(await page.locator('.veil').count(), 0)
  await connect(false)
  await page.getByText('手柄断开了').waitFor()
  await connect(true)
  await pad(0)
  await frames(5)
  await page.getByText('休息一下').waitFor()
  await pad(0, 0)
  await press(0)
  await phase('drive')
  await pad(0)
  await page.locator('.kart-steer').tap()
  await frames(4)
  assert.equal(await game.getAttribute('data-device'), 'touch')
  await pad(0, 0)
  await press(0)
  for (let i = 0; i < 10; i++) {
    await page.locator('.kart-steer').tap()
    assert.equal(await game.getAttribute('data-device'), 'touch')
    await press(0)
    assert.equal(await game.getAttribute('data-device'), 'gamepad')
  }
  await connect(false)
  await click('用触屏继续')
  await phase('drive')
  await click('暂停')
  await page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
  const raceSave = await saved('kart-1')
  assert.ok(raceSave.race.cars[0].s >= frozen)
  await click('去开车')
  await click('继续比赛')
  await phase('drive')
  assert.equal(await game.getAttribute('data-driver'), '1')
  await page.keyboard.press('Escape')
  await click('重新开始')
  await click('放弃并重开')
  await phase('garage')
  await page.waitForSelector('.game-host[data-load-ms]')
  assert.ok(!(await saved('kart-1')))
  await page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
  await click('兜风练习')
  await click('去开车')
  await page.waitForSelector('.game-host[data-load-ms]')
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [568, 320],
    [744, 1133],
    [1133, 744],
  ]) {
    await page.setViewportSize({ width, height })
    await frames(3)
    for (const s of ['.kart-go', '.kart-pedal', '.kart-choose']) await bounds(s)
  }
  await click('刺猬')
  await click('出发')
  await phase('drive')
  const cdp = await page.context().newCDPSession(page)
  const steering = await bounds('.kart-steer'),
    drift = await bounds('.kart-drift')
  const touch = (type, ...points) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
    })
  await page.waitForFunction(() => Number(document.querySelector('.kart').dataset.distance) > 75)
  const left = { x: steering.x - 14, y: steering.y }
  await touch('touchStart', steering)
  await touch('touchMove', left)
  await touch('touchStart', left, drift)
  await page.waitForSelector('.kart-drift.ready')
  await touch('touchCancel')
  await frames(3)
  assert.equal(await page.locator('.kart-drift.holding,.kart-speed.fast').count(), 0)
  await page.keyboard.down('ArrowLeft')
  await page.keyboard.down('Space')
  await page.waitForSelector('.kart-drift.ready')
  await page.keyboard.up('Space')
  await page.keyboard.up('ArrowLeft')
  await page.waitForSelector('.kart-speed.fast')
  await click('暂停')
  const previous = await saved('kart-1-practice')
  assert.equal(previous.race.cars.length, 1)
  await page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
  await click('去开车')
  await click('继续比赛')
  await phase('drive')
  await page
    .locator('.kart canvas')
    .first()
    .evaluate((el) => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
  await page.getByText('休息一下').waitFor()
  assert.equal(await game.getAttribute('data-renderer'), 'canvas')
  await click('继续玩')
  await phase('drive')
  await page.waitForSelector('.kart-item[aria-label="使用纸风车"]', { timeout: 20000 })
  await page.locator('.kart-item').tap()
  await page.waitForSelector('.kart-speed.fast')
  await page.setViewportSize({ width: 390, height: 844 })
  await frames(4)
  for (const s of ['.kart-steer', '.kart-drift', '.kart-position', '.kart-item']) await bounds(s)
  await phase('result')
  assert.equal(await page.locator('.kart-results-gates span').count(), 3)
  await bounds('.kart-go')
  assert.ok(!(await saved('kart-1-practice')))
  const pending = await page.evaluate(
    (id) => JSON.parse(localStorage['rounds:' + id]).pending.filter((r) => r.game === 'kart'),
    id,
  )
  assert.equal(pending.length, 1)
  assert.equal(pending[0].id, previous.id)
  assert.equal(pending[0].kart_laps, 1)
  assert.ok(pending[0].kart_gates > 0)
  await click('再跑一圈')
  await phase('count')
  await page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
  await page.context().setOffline(false)
  await page.waitForFunction((id) => JSON.parse(localStorage['rounds:' + id]).pending.length === 0, id)
  const dashboard = await post(admin, 'dashboard')
  const rows = dashboard.rounds.filter((r) => r.game === 'kart' && r.child === id)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].games, 1)
  const kid = dashboard.children.find((c) => c.id === id)
  kid.options.kart = { ...kid.options.kart, competition: false, calm: true, level: 2 }
  await post(admin, 'child', { id, rev: kid.rev, profile: kid })
  await page.getByText('溪谷竞速', { exact: true }).waitFor({ state: 'detached' })
  await click('去开车')
  await page.getByText(/挑战 · 1 圈/).waitFor()
  await page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
  // Drive an entire six-kart race in WebGL, including a parent-enforced pause.
  const profile = (await post(admin, 'dashboard')).children.find((c) => c.id === id)
  profile.options.kart.competition = true
  await post(admin, 'child', { id, rev: profile.rev, profile })
  await click('溪谷竞速')
  await page.setViewportSize({ width: 844, height: 390 })
  await connect(true)
  await press(0)
  await press(0)
  await phase('garage')
  await page.waitForSelector('.game-host[data-load-ms]')
  await page.getByText(/挑战 · 3 圈/).waitFor()
  assert.equal(await game.getAttribute('data-renderer'), 'three')
  await press(0)
  await phase('drive')
  await pad(7)
  await post(admin, 'pause', { id, paused: true })
  await page.getByText('家长暂停了游戏').waitFor()
  await pad(7, 0)
  const stopped = await distance()
  await press(3)
  await press(0)
  assert.equal(await distance(), stopped)
  await post(admin, 'pause', { id, paused: false })
  await page.getByText('休息一下').waitFor()
  await frames(3)
  await press(0)
  await phase('drive')
  await pad(7)
  await page.waitForSelector('.kart-item[aria-label="使用纸风车"]', { timeout: 20000 })
  await press(4)
  await page.waitForSelector('.kart-speed.fast')
  await phase('result')
  await pad(7, 0)
  assert.match(await page.locator('.kart-medal').innerText(), /第 [1-6] 名/)
  assert.equal(await distance(), 2160)
  assert.ok(!(await saved('kart-2')))
  await bounds('.kart-go')
  await press(13)
  await press(0)
  await phase('garage')
  await press(0)
  await phase('drive')
  const local = await saved('kart-2')
  assert.equal(local.race.cars.length, 6)
  // Simulate a newer server-side discard. The outgoing component must not put its old save back.
  let revision
  for (let attempts = 0; attempts < 30; attempts++) {
    const { saves } = await post(page, 'play', { game: 'kart' })
    const current = saves.find((s) => s.slot === 'kart-2')
    if (current?.value && JSON.parse(current.value).id === local.id) {
      revision = current.rev
      break
    }
    await page.waitForTimeout(350)
  }
  assert.ok(Number.isSafeInteger(revision), 'expected the new round to sync before the remote discard')
  await post(page, 'play', { id, game: 'kart', saves: [{ slot: 'kart-2', rev: revision, value: null }] })
  await phase('garage')
  await page.waitForSelector('.game-host[data-load-ms]')
  assert.ok(!(await saved('kart-2')))
  assert.equal(await page.locator('.kart-go').innerText(), '出发')
  await frames(4)
  await press(1)
  await page.waitForSelector('[data-game="kart"]')
  assert.deepEqual(errors, [])
  console.log(
    'Kart: WebGL 3 laps, Xbox mapping, parent pause, 10 handoffs, touch cancellation, offline resume, finish and sync OK',
  )
} catch (e) {
  console.log(await page.locator('body').innerText(), errors)
  throw e
} finally {
  await close()
}
