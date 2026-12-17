import assert from 'node:assert/strict'
import {
  cpSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { player } from './player.mjs'

// Build a real additional game in an isolated project. The working copy is never modified.
const root = process.cwd()
const dir = mkdtempSync(join(tmpdir(), 'forest-plugin-'))
try {
  for (const path of [
    'src',
    'public',
    'backend',
    'shared',
    'scripts',
    'templates',
    'server.mjs',
    'vite.config.ts',
    'tsconfig.json',
    'index.html',
    'package.json',
  ])
    cpSync(path, join(dir, path), { recursive: true })
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction')
  process.chdir(dir)
  const generate = (id) =>
    execFileSync(process.execPath, ['scripts/new-game.mjs', id, '寻找星星'], { stdio: 'pipe' })
  generate('star-tap')
  assert.throws(() => generate('star-tap'))
  assert.throws(() => generate('../outside'))
  const path = 'src/games/star-tap/manifest.json'
  const read = (f) => JSON.parse(readFileSync(f, 'utf8'))
  const manifest = read(path)
  manifest.order = -10
  manifest.assets = ['game-assets/night.txt']
  mkdirSync('public/game-assets', { recursive: true })
  writeFileSync('public/game-assets/night.txt', 'stars')
  writeFileSync(path, JSON.stringify(manifest))
  execFileSync('npm', ['run', 'build'], { stdio: 'inherit' })
  const packs = read('dist/packs.json')
  assert.equal(Object.keys(packs)[0], 'star-tap')
  assert.ok(packs['star-tap'].files.some((f) => f.url === '/game-assets/night.txt'))
  const sw = readFileSync('dist/sw.js', 'utf8')
  for (const pack of Object.values(packs))
    for (const file of pack.files) assert.ok(!sw.includes(file.url.slice(1)))
  const three = packs.bowling.files.filter((f) => f.url.includes('three'))
  assert.ok(three.length > 0)
  for (const file of three) {
    assert.ok(packs.fruit.files.some((f) => f.url === file.url))
    for (const id of ['ludo', 'fish', 'star-tap'])
      assert.ok(!packs[id].files.some((f) => f.url === file.url))
  }
  const { page, click, close, admin, post, id, errors } = await player()
  try {
    await click('孩子')
    await click('编辑')
    await click('游戏')
    await page.getByText('寻找星星 · 玩法与辅助').click()
    await page.getByLabel('加大星星').uncheck()
    await click('保存档案')
    await page
      .getByText(/已保存/)
      .first()
      .waitFor()
    assert.equal((await post(admin, 'dashboard')).children[0].options['star-tap'].large, false)
    await click('进入游戏')
    const tile = page.locator('[data-game="star-tap"]')
    await tile.locator('.pack-state.cached').waitFor()
    await page.context().setOffline(true)
    await page.reload()
    await page.getByText('离线游玩').waitFor()
    assert.equal(
      await page.evaluate(() => fetch('/game-assets/night.txt').then((r) => r.text())),
      'stars',
    )
    await click('开始找星星')
    await page.waitForSelector('.stars')
    assert.equal(await page.locator('.stars.large').count(), 0)
    for (let i = 0; i < 5; i++) await click('点亮星星')
    await page.getByText(/夜空点亮啦/).waitFor()
    await click('回到大厅')
    await page.context().setOffline(false)
    await page.waitForFunction((id) => JSON.parse(localStorage['rounds:' + id]).pending.length === 0, id)
    const dashboard = await post(admin, 'dashboard')
    assert.equal(dashboard.rounds.find((r) => r.game === 'star-tap').starlight, 5)
    assert.equal(dashboard.progress.find((r) => r.slot === 'star-tap-1-best').value, '5')
    assert.ok(dashboard.events.some((e) => e.label === manifest.achievements[0]))
    await admin.goto(new URL('/parent', page.url()).href)
    await admin.getByRole('button', { name: '统计', exact: true }).click()
    await admin.getByText(/点亮 5 颗星/).waitFor()
    assert.deepEqual(errors, [])
    console.log(
      'Generated game: registration, settings, isolated assets, offline play, sync and report OK',
    )
  } finally {
    await close()
  }
} finally {
  process.chdir(root)
  rmSync(dir, { recursive: true, force: true })
}
