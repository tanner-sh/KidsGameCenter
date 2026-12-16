import { Kind as F, multiBonus } from './kinds.ts'
import type { Body } from './physics.ts'
import type { Point } from './tracking.ts'

export const icons = [
  '🍉',
  '🍊',
  '🍎',
  '🥝',
  '🍍',
  '🍓',
  '🍑',
  '🥥',
  '⭐',
  '❄️',
  '🌧',
  '🎁',
  '⏱',
  '🍇',
  '🍋',
  '☁️',
]
export const menus = [
  { name: '夏日西瓜', fruit: [F.Melon, F.Melon, F.Orange] },
  { name: '草莓云朵', fruit: [F.Strawberry, F.Coconut, F.Strawberry] },
  { name: '热带日出', fruit: [F.Pineapple, F.Lemon, F.Orange] },
  { name: '葡萄花园', fruit: [F.Grape, F.Kiwi, F.Apple] },
]
export type Task = { mode: string; recipe: number; targets: number[]; done: boolean[]; pair: boolean }
export function order(mode: string, level: number, recipe: number): Task {
  const targets: number[] =
    mode === 'duo'
      ? [F.Melon, F.Orange, F.Melon, F.Orange]
      : mode === 'training'
        ? [F.Apple, F.Orange, F.Melon]
        : [...menus[recipe].fruit]
  return {
    mode,
    recipe,
    targets,
    done: targets.map(() => false),
    pair: mode === 'training' || (mode === 'juice' && level === 2),
  }
}
export const complete = (t: Task) => t.done.every(Boolean)
export function wanted(t: Task) {
  const missing = t.targets.map((_, i) => i).filter((i) => !t.done[i])
  if (t.mode === 'duo')
    return [missing.find((i) => i % 2 === 0), missing.find((i) => i % 2 === 1)].filter(
      (i) => i !== undefined,
    )
  return missing.slice(0, t.pair && missing.length === 2 ? 2 : 1)
}
export function collect(t: Task, fruit: number, side: number, stroke: number[]) {
  const need = wanted(t)
  if (t.pair && need.length === 2) {
    const available = [...stroke]
    for (const i of need) {
      const index = available.indexOf(t.targets[i])
      if (index < 0) return false
      available.splice(index, 1)
    }
    for (const i of need) t.done[i] = true
  } else {
    const i = need.find((i) => t.targets[i] === fruit && (t.mode !== 'duo' || i % 2 === side))
    if (i === undefined) return false
    t.done[i] = true
    stroke.length = 0
  }
  return true
}
// Align both targets on one reachable swipe. Co-op keeps a player's fruit on their side.
export function layoutTask(
  t: Task,
  bodies: Body[],
  w: number,
  r: number,
  gravity: number,
  slower: boolean,
) {
  const need = wanted(t)
  return need.map((i, j) => {
    const b = bodies[j]
    b.type = t.targets[i]
    b.x =
      t.mode === 'duo'
        ? w * (i % 2 ? 0.74 : 0.26)
        : w / 2 + (j - (need.length - 1) / 2) * Math.min(2.5 * r, w * 0.46)
    b.vx = 0
    b.vy = -Math.sqrt(2 * gravity * (b.y - (slower ? 180 : 245)))
    return b
  })
}
export type Swing = { dx: number; dy: number; count: number; fruit: number[]; side: number; at: number }
export const newSwing = (x: number, w: number, at: number): Swing => ({
  dx: 0,
  dy: 0,
  count: 0,
  fruit: [],
  side: x < w / 2 ? 0 : 1,
  at,
})
export function segment(s: Swing, dx: number, dy: number, at: number) {
  const len = Math.hypot(dx, dy)
  const reset =
    at - s.at > 220 || (len > 3 && dx * s.dx + dy * s.dy < -0.5 * len * Math.hypot(s.dx, s.dy))
  if (reset) {
    s.count = 0
    s.fruit = []
  }
  if (len > 2) {
    s.dx = dx
    s.dy = dy
  }
  const speed = len / Math.max(4, at - s.at)
  s.at = at
  return speed
}
export function addCut(s: Swing, kind: number) {
  s.fruit.push(kind)
  s.count++
  return multiBonus(s.count) - multiBonus(s.count - 1)
}
// Order by first intersection with the circle, independent of render order.
export function along(a: Point, b: Point, o: Point, r: number) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = Math.hypot(dx, dy) || 1
  const x = o.x - a.x,
    y = o.y - a.y
  return Math.max(
    0,
    (x * dx + y * dy) / len - Math.sqrt(Math.max(0, r * r - ((x * dy - y * dx) / len) ** 2)),
  )
}
