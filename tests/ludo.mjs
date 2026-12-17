import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'

const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const { server, url, post, password, code, pair } = await fixture()
const parent = await b.newPage()
await post(parent, 'setup', { name: 'admin', code, password })
await parent.goto(url + 'parent')
await parent.getByText('添加第一个孩子').click()
await parent.getByText('保存档案').click()
await parent.getByText('已保存', { exact: false }).first().waitFor()
const { children } = await post(parent, 'dashboard')
const childId = children[0].id

const ctxA = await b.newContext({ viewport: { width: 1133, height: 744 }, hasTouch: true })
const ctxB = await b.newContext({ viewport: { width: 744, height: 1133 }, hasTouch: true })
const pageA = await ctxA.newPage()
const pageB = await ctxB.newPage()
const errors = []
pageA.on('pageerror', (e) => errors.push('A:' + e.message))
pageB.on('pageerror', (e) => errors.push('B:' + e.message))
pageA.setDefaultTimeout(8000)
pageB.setDefaultTimeout(8000)

try {
  await pair(parent, pageA, childId)
  await pair(parent, pageB, childId)

  // 1. 本地亲子合作模式 + 选飞船/主题 + 掷骰子 + 存档恢复
  await pageA.goto(url)
  assert.ok(await pageA.evaluate(() => document.body.scrollWidth <= innerWidth))
  await pageA.getByRole('button', { name: /进入太空站/ }).click()
  await pageA.getByText('小飞船大冒险').waitFor()
  await pageA.getByRole('button', { name: /小飞碟/ }).click()
  await pageA.getByRole('button', { name: /糖果土星/ }).click()
  await pageA.getByRole('button', { name: /亲子合作/ }).click()
  await pageA.getByRole('button', { name: /发射出发/ }).click()
  await pageA.locator('.space-board').waitFor()
  assert.ok(await pageA.evaluate(() => document.body.scrollWidth <= innerWidth))
  await pageA.getByRole('button', { name: '掷骰子' }).click()
  await pageA.waitForTimeout(1400)
  // 退出再进应显示继续上次冒险
  await pageA.getByLabel('回到大厅', { exact: true }).first().click()
  await pageA.getByRole('button', { name: /进入太空站/ }).click()
  await pageA.getByRole('button', { name: /继续上次的太空冒险/ }).waitFor()

  // 2. 两台设备在线联机房间
  await pageA.getByRole('button', { name: /联机房间/ }).click()
  await pageA.getByRole('button', { name: /快局 · 1 架/ }).click()
  await pageA.getByRole('button', { name: /点此切换/ }).click()
  await pageA.getByRole('button', { name: /创建太空房间/ }).click()
  await pageA.locator('.room-code').waitFor()
  const roomCode = (await pageA.locator('.room-code').textContent()).trim()
  assert.match(roomCode, /^\d{4}$/)

  await pageB.goto(url)
  await pageB.getByRole('button', { name: /进入太空站/ }).click()
  await pageB.getByRole('button', { name: /联机房间/ }).click()
  await pageB.getByLabel('输入 4 位房间号').fill(roomCode)
  await pageB.getByRole('button', { name: '加入', exact: true }).click()
  await pageB.getByText('等待房主发射').waitFor()

  // 房主开始游戏，两台设备都进入太空棋盘
  await pageA.getByRole('button', { name: /开始发射/ }).click()
  await pageA.locator('.space-board').waitFor()
  await pageB.locator('.space-board').waitFor()
  assert.ok(await pageB.evaluate(() => document.body.scrollWidth <= innerWidth))

  const action = (page, action, extra = {}) => post(page, 'ludo', { action, code: roomCode, ...extra })
  const read = () => action(pageA, 'state')
  const first = await read()
  assert.equal(first.state.size, 1)
  assert.equal(first.state.mode, 'coop')
  assert.equal(first.state.rolls, 0)
  await pageA.getByRole('button', { name: '掷骰子' }).click()
  // A peer can receive the roll and automatic move together, skipping the temporary banner.
  await pageB.locator('.play-shell[data-rolls="1"]').waitFor()
  await ctxB.setOffline(true)
  // The same expected sequence must not advance the room a second time.
  const duplicate = await action(pageA, 'roll', { seq: first.seq, roundId: first.roundId })
  assert.equal(duplicate.state.rolls, 1)
  await pageA.waitForTimeout(1900)
  await ctxB.setOffline(false)
  await pageB.getByLabel('回到大厅', { exact: true }).first().click()
  await pageB.getByRole('button', { name: /进入太空站/ }).click()
  await pageB.getByRole('button', { name: /找回房间/ }).click()
  await pageB.locator('.space-board').waitFor()
  assert.deepEqual((await action(pageB, 'state')).mySeats, [1])
  // Drive both seats through the same authenticated endpoint as the UI.
  // The clients can also auto-move while requests are in flight.
  async function finish() {
    let view = await read()
    for (let step = 0; step < 300 && view.state.phase !== 'done'; step++) {
      const { state, roundId, seq } = view
      const page = state.turn ? pageB : pageA
      const op = state.phase === 'roll' ? 'roll' : 'move'
      const args = { seq, roundId, plane: 0 }
      view = await action(page, op, args)
      const replay = await action(page, op, args)
      assert.ok(replay.seq >= view.seq)
      if (replay.seq === view.seq) assert.deepEqual(replay.state, view.state)
      view = replay
    }
    assert.equal(view.state.phase, 'done')
    await Promise.all([pageA, pageB].map((p) => p.locator('.win-veil').waitFor()))
    assert.deepEqual((await action(pageB, 'state')).state, view.state)
    return view
  }
  const won = await finish()
  await pageA.getByRole('button', { name: /再来一局/ }).click()
  await pageB.locator('.win-veil').waitFor({ state: 'hidden' })
  const second = await read()
  assert.notEqual(second.roundId, won.roundId)
  assert.equal((await action(pageA, 'roll', { seq: second.seq, roundId: won.roundId })).seq, second.seq)
  await finish()
  await pageA.locator('.win-veil .ghost-btn').click()
  await pageB.locator('.win-veil .launch-btn').waitFor()
  assert.ok((await action(pageB, 'state')).host)
  await pageB.getByLabel('回到大厅', { exact: true }).first().click()
  await pageA.getByLabel('回到大厅', { exact: true }).first().click()
  await pageA.waitForFunction(
    () =>
      JSON.parse(localStorage['rounds:' + JSON.parse(localStorage['forest-offline']).id]).pending
        .length === 0,
  )
  const rows = (await post(parent, 'dashboard')).rounds.filter((r) => r.game === 'ludo')
  assert.equal(
    rows.reduce((a, r) => a + r.games, 0),
    2,
  )
  assert.deepEqual(errors, [])
  console.log('Space Ludo solo/coop, autosave/resume, layout and 2-device online room OK')
} finally {
  server.kill()
  await ctxA.close()
  await ctxB.close()
  await b.close()
}
