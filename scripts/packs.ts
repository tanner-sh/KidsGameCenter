import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Manifest, Plugin } from 'vite'
import { catalog } from '../shared/catalog.mjs'
export const gameFiles = new Set<string>()
export function packs(): Plugin {
  return {
    name: 'forest-game-packs',
    apply: 'build',
    writeBundle({ dir }) {
      const root = dir || 'dist'
      const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
      const entries = Object.fromEntries(
        readdirSync('src/games')
          .filter((x) => !x.startsWith('.'))
          .map((id) => {
            const path = 'src/games/' + id + '/manifest.json'
            return [path, read(path)]
          }),
      )
      const { games } = catalog(entries)
      const manifest: Manifest = read(root + '/.vite/manifest.json')
      const gameEntry = /^src\/games\/[^/]+\/(Game\.vue|index\.ts)$/
      function dependencies(key: string, shell = false) {
        const files = new Set<string>(),
          seen = new Set<string>()
        function visit(id: string) {
          if (seen.has(id) || (gameEntry.test(id) && (shell || id !== key))) return
          seen.add(id)
          const chunk = manifest[id]
          if (!chunk) throw Error('缺少构建资源 ' + id)
          for (const file of [chunk.file, ...(chunk.css || []), ...(chunk.assets || [])]) files.add(file)
          for (const dep of [...(chunk.imports || []), ...(chunk.dynamicImports || [])]) visit(dep)
        }
        visit(key)
        return files
      }
      const shell = dependencies('index.html', true)
      const index: Record<string, unknown> = {}
      gameFiles.clear()
      for (const game of games) {
        const prefix = 'src/games/' + game.id + '/'
        const candidates = ['index.ts', 'Game.vue'].filter((entry) => existsSync(prefix + entry))
        if (candidates.length !== 1) throw Error(prefix + ' 必须且只能提供一个入口 Game.vue 或 index.ts')
        const key = prefix + candidates[0]
        const assets = dependencies(key)
        // Vite includes imported assets, workers and WASM. Explicit entries cover public/ files.
        for (const file of game.assets || []) assets.add(file)
        const files = Array.from(assets)
          .filter((f) => !shell.has(f))
          .map((f) => {
            gameFiles.add(f)
            const data = readFileSync(root + '/' + f)
            return {
              url: '/' + f,
              bytes: data.length,
              hash: createHash('sha256').update(data).digest('hex'),
            }
          })
        if (!files.length) throw Error('游戏必须独立按需加载 ' + game.id)
        index[game.id] = { version: game.version, files }
      }
      writeFileSync(root + '/catalog.json', JSON.stringify(entries))
      writeFileSync(root + '/packs.json', JSON.stringify(index))
    },
  }
}
