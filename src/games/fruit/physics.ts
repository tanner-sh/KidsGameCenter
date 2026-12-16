import { Kind, plainFruits, isFruit, type Wave } from './kinds.ts'

export type Body = {
  x: number
  y: number
  r: number
  type: number
  angle: number
  spin: number
  side: number
  vx: number
  vy: number
  omega: number
}
export const FLOOR = 620
export const caps = [8, 12, 18]

export function make(x: number, y: number, type: number, r: number, rand = Math.random): Body {
  return { x, y, type, r, side: 0, angle: 0, spin: 0, vx: 0, vy: 0, omega: rand() * 3 - 1.5 }
}
export const gravityFor = (easy: boolean, scale: number) => (easy ? 510 : 770) / scale

export type LaunchOptions = {
  w: number
  r: number
  gravity: number
  count: number
  easy: boolean
  wave: Wave
  clouds: boolean
  rand?: () => number
}
// Pick what a new body is. Power fruits and clouds are rare, plain fruit the rest.
export function pickType(o: Pick<LaunchOptions, 'easy' | 'wave' | 'clouds'>, rand = Math.random) {
  const roll = rand()
  const power = 0.095 * o.wave.power,
    cloud = o.clouds ? 0.07 * o.wave.cloud : 0
  if (roll < power) return Kind.Double + Math.floor(rand() * (o.easy ? 4 : 5))
  if (roll < power + cloud) return Kind.Cloud
  return plainFruits[Math.floor(rand() * plainFruits.length)]
}
export function launchBatch(o: LaunchOptions): Body[] {
  const rand = o.rand ?? Math.random,
    out: Body[] = []
  for (let i = 0; i < o.count; i++) {
    const x = o.r + ((o.w - 2 * o.r) * (i + 0.2 + rand() * 0.6)) / o.count
    const b = make(x, 610 + o.r, pickType(o, rand), o.r, rand)
    b.vx = (o.w / 2 - x) * (0.13 + rand() * 0.23)
    b.vy = -Math.sqrt(2 * o.gravity * (b.y - 140 - rand() * 145))
    out.push(b)
  }
  return out
}
// Seconds until the next batch.
export function launchGap(o: {
  rain: boolean
  easy: boolean
  elapsed: number
  wave: Wave
  scale: number
}) {
  if (o.rain) return 0.32 * o.scale
  if (o.easy) return 1.32 * o.scale
  return Math.max(0.5, o.wave.gap - Math.min(0.2, o.elapsed * 0.003)) * o.scale
}
export function batchSize(
  o: { cap: number; airborne: number; easy: boolean; level: number; wave: Wave; rush: boolean },
  rand = Math.random,
) {
  return Math.max(
    0,
    Math.min(
      o.cap - o.airborne,
      o.easy ? 3 : 5,
      1 + Math.floor(rand() * (o.level + 1)) + o.wave.extra + (o.rush ? 2 : 0),
    ),
  )
}

export function compact<T>(arr: T[], keep: (x: T) => boolean) {
  let n = 0
  for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[n++] = arr[i]
  arr.length = n
}
// Advance bodies in place. Returns how many whole fruit fell out of the bottom unsliced.
export function step(
  bodies: Body[],
  dt: number,
  o: { gravity: number; frozen: boolean; idle: boolean; now: number },
) {
  let missed = 0
  for (const b of bodies) {
    const k = dt * (o.frozen && !b.side ? 0.48 : 1)
    b.spin += k * 1.7
    if (o.idle) b.angle = Math.sin(o.now + b.type) * 0.2
    else {
      b.vy += o.gravity * k
      b.y += b.vy * k
      b.x += b.vx * k
      b.angle += b.omega * k
    }
    if (!b.side && !o.idle && b.y > FLOOR + b.r && b.vy >= 0 && isFruit(b.type)) missed++
  }
  compact(bodies, (b) => b.y <= FLOOR + b.r || b.vy < 0)
  return missed
}
// Split a body along the swipe direction (dx, dy of length len).
// A faster swipe throws both halves further along the blade and spins them harder.
export function slice(o: Body, dx: number, dy: number, len: number, speed = len / 24): Body[] {
  const push = Math.min(speed * 24, 80) * 1.6
  return [-1, 1].map((side) => ({
    ...o,
    side,
    angle: Math.atan2(dy, dx),
    omega: side * (1.9 + Math.min(speed * 24, 80) / 40),
    vx: o.vx * 0.35 + ((side * dy) / len) * 176 + (dx / len) * push,
    vy: o.vy * 0.2 - 130 - ((side * dx) / len) * 176 + (dy / len) * push,
  }))
}
