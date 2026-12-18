import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { catalog } from '../shared/catalog.mjs'
import { entry } from './products.mjs'
import { games } from '../backend/catalog.mjs'

const [, , id, title] = process.argv
if (
  !/^[a-z][a-z-]{0,39}$/.test(id ?? '') ||
  id === 'constructor' ||
  !title?.trim() ||
  /[\r\n]/.test(title) ||
  title.length > 32
)
  throw Error('用法 npm run game:new -- star-tap "点亮星星"。ID 使用小写英文字母和连字符，以字母开头。')
const dir = 'src/games/' + id
if (existsSync(dir)) throw Error('游戏目录已存在，已保留原文件')
const source = fileURLToPath(new URL('../templates/game/', import.meta.url))
const game = JSON.parse(readFileSync(source + 'manifest.json', 'utf8'))
Object.assign(game, {
  id,
  kind: id,
  name: title.trim(),
  order: 1 + Math.max(-1, ...games.map((g) => g.order)),
  achievements: [title.trim() + '小达人'],
})
catalog(Object.fromEntries([...games, game].map((g) => ['src/games/' + g.id + '/manifest.json', g])))
mkdirSync(dir)
copyFileSync(source + 'Game.vue', dir + '/Game.vue')
writeFileSync(dir + '/manifest.json', JSON.stringify(game, null, 2) + '\n', { flag: 'wx' })
writeFileSync(
  dir + '/CHANGELOG.md',
  '# ' + game.name + '更新记录\n\n' + entry(game.version, '首次加入' + game.name + '。'),
  { flag: 'wx' },
)
console.log('已生成 ' + dir + '。重启开发服务以载入清单，接入说明见 docs/game-sdk.md。')
