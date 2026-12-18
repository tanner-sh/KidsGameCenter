import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { games, byId } from '../backend/catalog.mjs'
import { validVersion } from '../shared/version.mjs'
import { app, compare, entry, logPath, pending, products, read } from './products.mjs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd()
const json = (path) => JSON.parse(read(path))
const file = (game) => (game.id ? 'src/games/' + game.id + '/manifest.json' : 'package.json')
const show = (base, path) => JSON.parse(git('show', base + ':' + path))
const lines = (s) => s.split('\0').filter(Boolean)

function bump(game, kind, note = pending, ...extra) {
  const i = ['major', 'minor', 'patch'].indexOf(kind)
  if (!game || i < 0 || extra.length || !note.trim() || /[\r\n]/.test(note))
    throw Error(
      '用法 npm run version:game -- <id> patch|minor|major "更新说明" 或 npm run version:app -- patch|minor|major "更新说明"',
    )
  products()
  const next = game.version
    .split('.')
    .map((n, j) => (j < i ? n : j === i ? Number(n) + 1 : 0))
    .join('.')
  if (!validVersion(next)) throw Error('超出版本号范围')
  const path = file(game)
  const source = read(path).replace(/("version"\s*:\s*")[^"]+"/, (_, key) => key + next + '"')
  if (JSON.parse(source).version !== next) throw Error('无法修改 ' + path)
  const log = logPath(game)
  const history = read(log).replace(/^## v/m, () => entry(next, note.trim()) + '\n## v')
  if (!game.id) {
    const lock = json('package-lock.json')
    lock.version = lock.packages[''].version = next
    writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n')
  }
  writeFileSync(path, source)
  writeFileSync(log, history)
  console.log(game.name, game.version, '→', next, log, note === pending ? '请补充更新内容' : '')
}

function baseline() {
  if (git('rev-parse', '--is-shallow-repository') === 'true')
    throw Error('请先获取完整 Git 历史和发布标签')
  const ref = git(
    'describe',
    '--first-parent',
    '--tags',
    '--match',
    'release/*',
    '--abbrev=0',
    '--always',
    'HEAD',
  )
  if (ref.startsWith('release/')) return ref
  // Before the first formal deployment, use the commit that introduced the root log.
  const initial = git('log', '--first-parent', '--diff-filter=A', '--format=%H', '--', 'CHANGELOG.md')
    .split('\n')
    .at(-1)
  return initial || 'HEAD'
}

function check() {
  const current = products()
  const lock = json('package-lock.json')
  if (app.version !== lock.version || app.version !== lock.packages[''].version)
    throw Error('package-lock.json 与游戏中心版本不一致')
  const base = baseline()
  const before = show(base, 'package.json')
  const previous = new Map(
    lines(git('ls-tree', '-rz', '--name-only', base, 'src/games'))
      .filter((p) => /^src\/games\/[^/]+\/manifest\.json$/.test(p))
      .map((p) => {
        const g = show(base, p)
        return [g.id, g]
      }),
  )
  // Ignore diffs made entirely of standalone comment lines. Keep mixed edits.
  const comments = '^[[:space:]]*(//([[:space:]].*)?|<!--[^>]*-->|/[*][^*]*[*]/)[[:space:]]*$'
  const changed = new Set([
    ...lines(git('diff', '--no-renames', '-I', comments, '--name-only', '-z', base, '--')),
    ...lines(git('ls-files', '--others', '--exclude-standard', '-z')),
  ])
  const reasons = new Map()
  const mark = (game, path) => {
    if (!reasons.has(game)) reasons.set(game, path)
  }
  const additions = games.filter((g) => !previous.has(g.id))
  for (const g of previous.values()) if (!byId.has(g.id)) mark(app, '移除 ' + g.id)
  for (const g of additions) mark(app, '新增 ' + g.id)
  for (const path of changed) {
    if (/\.(md|test\.[jt]s|test\.mjs)$/i.test(path)) continue
    const own = /^src\/games\/([^/]+)\//.exec(path)
    if (own) {
      if (byId.has(own[1])) mark(byId.get(own[1]), path)
      continue
    }
    const owners = games.filter(
      (game) =>
        game.assets?.some((f) => 'public/' + f === path) ||
        path === 'shared/' + game.id + '.mjs' ||
        path === 'backend/' + game.id + '.mjs' ||
        (game.id === 'ludo' && path === 'backend/rooms.mjs'),
    )
    if (owners.length) {
      for (const game of owners) mark(game, path)
    } else if (
      /^(src\/|backend\/|public\/|shared\/|server\.mjs$|index\.html$|vite\.config\.ts$|scripts\/(packs\.ts|release\.mjs|products\.mjs)$)/.test(
        path,
      )
    ) {
      mark(app, path)
      if (/^(src\/(sdk|engines|runtime)\/|shared\/|public\/voice\/)/.test(path))
        console.warn('请复核受共享改动影响的游戏并按需升版', path)
    }
  }
  const pkg = json('package.json')
  if (
    !isDeepStrictEqual(before.dependencies, pkg.dependencies) ||
    !isDeepStrictEqual(before.overrides, pkg.overrides)
  )
    mark(app, '运行依赖')
  const errors = []
  console.log('版本基线', base)
  for (const game of [app, ...games]) {
    const old = game.id ? previous.get(game.id) : before
    if (game.id && old && game.schemaVersion < old.schemaVersion)
      errors.push(game.name + ' 存档版本不能回退')
    if (!old?.version) {
      console.log(game.name, '初始版本', game.version)
      continue
    }
    const delta = compare(game.version, old.version)
    const why = reasons.get(game)
    const product = game.id ? current.games[game.id] : current.app
    if (delta < 0) errors.push(game.name + ' 版本不能回退')
    else if (!delta && why) errors.push(game.name + ' 变更未升版 · ' + why)
    else if (delta && !product.history.some((h) => h.version === old.version))
      errors.push(game.name + ' 请保留旧版更新记录 v' + old.version)
    if (
      !game.id &&
      additions.length &&
      delta > 0 &&
      game.version.split('.').slice(0, 2).join('.') === old.version.split('.').slice(0, 2).join('.')
    )
      errors.push('新增游戏至少需要升级游戏中心 minor')
    console.log(game.name, old.version, delta ? '→ ' + game.version : '未变')
  }
  if (errors.length) throw Error(errors.join('\n'))
  return current
}

async function release(command, args) {
  const current = check()
  const head = git('rev-parse', 'HEAD')
  const clean = () => {
    if (git('status', '--porcelain') || git('rev-parse', 'HEAD') !== head)
      throw Error('正式发布需要已提交且干净的工作区')
  }
  clean()
  if (command === 'build') {
    execFileSync('docker', ['compose', 'build', '--build-arg', 'GIT_COMMIT=' + head, 'forest'], {
      stdio: 'inherit',
    })
    return
  }
  const [url, mode] = args
  if (!url || (mode && mode !== '--write') || args.length > 2)
    throw Error('用法 npm run release:tag -- <部署地址> [--write]')
  const { verifyDeployment } = await import('./verify-deployment.mjs')
  const { release, manifest } = await verifyDeployment(url, head)
  if (!isDeepStrictEqual(manifest.products, current) || release.appVersion !== app.version)
    throw Error('服务器产品版本或更新记录与本地不符')
  clean()
  const tags = [
    'app/v' + app.version,
    ...games.map((g) => 'game/' + g.id + '/v' + g.version),
    'release/' + release.id,
  ]
  const create = []
  for (const tag of tags) {
    if (!git('tag', '--list', tag)) create.push(tag)
    else {
      const commit = git('rev-parse', 'refs/tags/' + tag + '^{commit}')
      if (tag.startsWith('release/') && commit !== head) throw Error('发布标签冲突 ' + tag)
      git('merge-base', '--is-ancestor', commit, head)
      if (!tag.startsWith('release/')) {
        const game = tag.startsWith('app/') ? app : byId.get(tag.split('/')[1])
        if (show(commit, file(game)).version !== game.version) throw Error('版本标签冲突 ' + tag)
      }
    }
  }
  if (!create.length) return console.log('所有标签均已存在')
  console.log(mode === '--write' ? '创建本地标签' : '预览，添加 --write 后创建本地标签', ...create)
  if (mode === '--write') {
    for (const tag of create) git('tag', '-a', tag, head, '-m', tag + ' · ' + release.id)
    console.log(
      '如需发布这些标签，执行 git push --atomic origin ' + create.map((t) => 'refs/tags/' + t).join(' '),
    )
  }
}

const [command, ...args] = process.argv.slice(2)
try {
  switch (command) {
    case 'list':
      console.table(
        [app, ...games].map((g) => ({
          ID: g.id || '中心',
          名称: g.name,
          版本: g.version,
          存档: g.schemaVersion ?? '—',
        })),
      )
      break
    case 'game':
      bump(byId.get(args.shift()), ...args)
      break
    case 'app':
      bump(app, ...args)
      break
    case 'check':
      check()
      break
    case 'tag':
    case 'build':
      await release(command, args)
      break
    default:
      throw Error('未知版本命令')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
