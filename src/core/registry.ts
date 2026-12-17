import { catalog } from '../../shared/catalog.mjs'
export type GameMode = { id: string; name: string; hint: string; competitive?: boolean }
export type GameSetting = { key: string; label: string; default: boolean }
export type Metric = {
  key: string
  label?: string
  unit?: string
  aggregate?: 'sum' | 'max'
  ratioOf?: string
}
export interface Game {
  lobby: {
    icon: string
    theme: 'garden' | 'space' | 'neon' | 'ocean'
    action: string
    tags: string[]
    modes?: GameMode[]
    gestureAction?: string
    voice?: string
  }
  assets?: string[]
  settings: GameSetting[]
  metrics: Metric[]
  slotLabels?: Record<string, string>
  id: string
  name: string
  kind: string
  category: string
  bg: string
  order: number
  hint: string
  version: string
  engine: 'vue' | 'canvas' | 'three' | 'custom'
  age: number
  orientation: 'any' | 'landscape' | 'portrait'
  input: ('touch' | 'mouse' | 'keyboard' | 'gamepad' | 'gesture')[]
  difficulty: number[]
  offline: boolean
  multiplayer: boolean
  achievements: string[]
  schemaVersion: number
  slots: Record<string, string>
  performance: { targetFPS: number; fallbackFPS: number }
}
export function setting(game: Game, options: Record<string, unknown> | undefined, key: string) {
  const value = options?.[key]
  return typeof value === 'boolean'
    ? value
    : (game.settings.find((s) => s.key === key)?.default ?? false)
}
const registry = catalog(
  import.meta.glob<Game>('../games/*/manifest.json', { eager: true, import: 'default' }),
)
export const games: Game[] = registry.games
export const byId = new Map(games.map((g) => [g.id, g]))
export const slotInfo = registry.slots as Map<
  string,
  { game: Game; type: string; name: string; level: number }
>
export const slots = ['skills', ...slotInfo.keys()]
export function compatible(game: Game) {
  // WebKit can hide hardware hints even after a successful pointer interaction.
  if (game.input.includes('touch') && game.input.includes('mouse') && 'PointerEvent' in window)
    return true
  return game.input.some((x) =>
    x === 'touch'
      ? navigator.maxTouchPoints > 0
      : x === 'mouse'
        ? matchMedia('(any-pointer:fine)').matches
        : x === 'keyboard' || (x === 'gamepad' && !!navigator.getGamepads),
  )
}
