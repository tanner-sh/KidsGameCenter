import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { validVersion } from '../shared/version.mjs'
import { games } from '../backend/catalog.mjs'

test('only stable numeric product versions are allowed', () => {
  for (const v of ['0.1.0', '10.20.31', '1.0.0']) assert.ok(validVersion(v))
  for (const v of ['v1.0.0', '01.0.0', '1.0', '1.0.0-rc', '1.0.0+1', '1.1.1 ', 42])
    assert.ok(!validVersion(v))
})

test('release checks include committed, staged, untracked and external game files', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'forest-versions-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const run = (bin, ...args) => execFileSync(bin, args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' })
  const git = (...args) => run('git', ...args)
  const version = (...args) => run(process.execPath, resolve('scripts/version.mjs'), ...args)
  const check = () => version('check')
  const file = (p) => join(dir, p)
  const read = (p) => readFileSync(file(p), 'utf8')
  const write = (p, s) => writeFileSync(file(p), s)
  for (const p of [
    'CHANGELOG.md',
    'package.json',
    'package-lock.json',
    'shared/bowling.mjs',
    ...games.flatMap((g) => ['manifest.json', 'CHANGELOG.md'].map((f) => 'src/games/' + g.id + '/' + f)),
  ])
    cpSync(p, file(p))
  mkdirSync(file('public/hands'), { recursive: true })
  write('public/hands/hand.task', 'original')
  git('init', '-q')
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.invalid')
  const commit = () => {
    git('add', '.')
    git('-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture')
  }
  commit()
  check()
  write('shared/bowling.mjs', '// 仅修改注释\n' + read('shared/bowling.mjs'))
  write('README.md', 'docs')
  check()
  write('public/hands/hand.task', 'new model')
  assert.throws(check, /水果风暴 变更未升版/)
  write('public/hands/hand.task', 'original')
  write('src/games/kart/new.ts', 'new course')
  assert.throws(check, /风铃小车队 变更未升版/)
  const id = 'src/games/kart/manifest.json'
  const before = JSON.parse(read(id))
  version('game', 'kart', 'minor', '新增赛道')
  const after = JSON.parse(read(id))
  const [major, minor] = before.version.split('.')
  assert.equal(after.version, major + '.' + (Number(minor) + 1) + '.0')
  assert.deepEqual({ ...after, version: before.version }, before)
  check()
  commit()
  git('tag', 'release/fixture')
  write('src/games/kart/new.ts', 'changed')
  commit()
  assert.throws(check, /风铃小车队 变更未升版/)
  version('game', 'kart', 'patch', '修复碰撞')
  const valid = read(id)
  write(id, JSON.stringify({ ...JSON.parse(valid), schemaVersion: 1 }))
  assert.throws(check, /存档版本不能回退/)
  write(id, valid)
  write('shared/bowling.mjs', 'shared')
  git('add', 'shared/bowling.mjs')
  assert.throws(check, /星际保龄球 变更未升版/)
  version('game', 'bowling', 'patch')
  assert.throws(check, /待填写/)
  const log = 'src/games/bowling/CHANGELOG.md'
  write(log, read(log).replace('待填写更新内容', '优化投球'))
  check()
  write('src/Devices.vue', 'parent')
  assert.throws(check, /森林游乐园 变更未升版/)
  version('app', 'patch', '家长界面')
  check()
  run(process.execPath, resolve('scripts/new-game.mjs'), 'tiny-demo', '测试星星')
  assert.throws(check, /至少需要升级游戏中心 minor/)
  version('app', 'minor', '加入测试星星')
  check()
  const logFile = 'src/games/tiny-demo/CHANGELOG.md'
  write(logFile, read(logFile).replace('v1.0.0', 'v2.0.0'))
  assert.throws(check, /CHANGELOG.md/)
})
