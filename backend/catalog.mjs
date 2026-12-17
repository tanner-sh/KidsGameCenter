import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { catalog } from '../shared/catalog.mjs'
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const root = 'src/games'
const entries = existsSync(root)
  ? Object.fromEntries(
      readdirSync(root)
        .filter((id) => !id.startsWith('.'))
        .map((id) => {
          const path = root + '/' + id + '/manifest.json'
          return [path, read(path)]
        }),
    )
  : read('dist/catalog.json')
export const { games, slots, badges, counters } = catalog(entries)
export const byId = new Map(games.map((g) => [g.id, g]))
