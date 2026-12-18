import { readFileSync } from 'node:fs'
import { validVersion } from '../shared/version.mjs'
import { games } from '../backend/catalog.mjs'

export const read = (file) => readFileSync(file, 'utf8')
export const app = { name: '森林游乐园', version: JSON.parse(read('package.json')).version }
export const logPath = (game) => (game.id ? 'src/games/' + game.id + '/' : '') + 'CHANGELOG.md'
export const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
export const pending = '待填写更新内容'
export function entry(version, note) {
  return '## v' + version + ' - ' + today() + '\n\n- ' + note + '\n'
}

export function compare(a, b) {
  const [ma, mi, patch] = a.split('.').map(Number)
  const [otherMa, otherMi, otherPatch] = b.split('.').map(Number)
  return ma - otherMa || mi - otherMi || patch - otherPatch
}

// Keep the source format small. The parent UI renders plain text, never Markdown HTML.
function product(game) {
  const path = logPath(game)
  const lines = read(path)
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.trim())
  const history = []
  if (!lines.shift()?.startsWith('# ')) throw Error(path + ' 缺少标题')
  for (const line of lines) {
    const match = /^## v(\S+) - (\d{4}-\d{2}-\d{2})$/.exec(line)
    const last = history.at(-1)
    if (match) {
      const [, version, date] = match
      if (!validVersion(version) || (last && compare(last.version, version) <= 0))
        throw Error(path + ' 版本必须是严格递减的 X.Y.Z')
      const time = Date.parse(date)
      if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date)
        throw Error(path + ' 日期无效 ' + date)
      history.push({ version, date, notes: [] })
    } else if (last && /^- \S/.test(line) && line.trim() !== '- ' + pending) {
      last.notes.push(line.slice(2).trim())
    } else throw Error(path + ' 请填写有效的版本标题和更新内容 ' + line)
  }
  if (!history.length || history[0].version !== game.version || history.some((h) => !h.notes.length))
    throw Error(path + ' 请为 v' + game.version + ' 和所有历史版本填写更新内容，最新版本放在最上方')
  return { name: game.name, version: game.version, history }
}

export function products() {
  return {
    app: product(app),
    games: Object.fromEntries(games.map((g) => [g.id, product(g)])),
  }
}
