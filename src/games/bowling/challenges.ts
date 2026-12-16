import { createWorld, HEAD_PIN_Z, launchBall, stepPhysics, type PhysicsWorld } from './physics.ts'
export const modes = {
  classic: '经典赛',
  training: '三球训练营',
  target: '星星球瓶',
  pattern: '趣味瓶阵',
  spare: '补中大师',
  family: '亲子对战',
}
export type Mode = keyof typeof modes
export type Drill = Exclude<Mode, 'classic' | 'family'>
export type Point = { x: number; z: number }
export const clamp = (x: number, max: number) => Math.max(-max, Math.min(x, max))
export function sweep(t: number, level: number) {
  return (level === 1 ? 0.36 : 0.65) * (1 - Math.abs((t % 4) - 2))
}
// Measure lateral travel per radian on an empty lane at each release speed.
// Only interpolate the input angle. Gutters and collisions still use the real simulation.
const factors = new Map<number, number>()
function travel(speed: number) {
  if (!factors.has(speed)) {
    const w = createWorld(2, [])
    launchBall(w, { angle: 0.01, speed })
    while (w.ball.z < HEAD_PIN_Z && !w.settled) stepPhysics(w, 1 / 60)
    factors.set(speed, w.ball.x / 0.01)
  }
  return factors.get(speed)!
}
export function release(level: number, x: number, target: number, speed: number) {
  const bin = Math.max(82, Math.min(124, speed * 10))
  const lo = Math.floor(bin),
    hi = Math.ceil(bin)
  const k = travel(lo / 10) + (travel(hi / 10) - travel(lo / 10)) * (bin - lo)
  return (target - x) / (k * (level === 1 ? 0.85 : 1))
}
export function trajectory(
  level: number,
  x: number,
  angle: number,
  speed: number,
  spin: number,
  depth: number,
) {
  const w = createWorld(level, [], x)
  launchBall(w, { angle, speed, spin })
  const points = [{ x, z: w.ball.z }]
  for (let i = 0; !w.settled && w.ball.z < depth && i < 280; i++) {
    stepPhysics(w, 1 / 60)
    if (i % 4 === 3 || w.ball.z >= depth) points.push({ x: w.ball.x, z: w.ball.z })
  }
  return points
}
export type Sample = { x: number; y: number; t: number }
export function flick(samples: Sample[], width: number, level: number) {
  const start = samples[0],
    end = samples.at(-1)!
  const dx = end.x - start.x,
    dy = Math.max(1, start.y - end.y)
  const tail = samples.find((p) => start.y - p.y >= dy * 0.65) ?? end
  const curve = (dx * (start.y - tail.y)) / dy - (tail.x - start.x)
  return {
    angle: clamp((dx / width) * 0.32, 0.36),
    speed: Math.min(12.8, Math.max(6.8, 6.2 + ((dy / width) * 850) / Math.max(40, end.t - start.t))),
    spin: level === 1 ? 0 : clamp((curve / width) * 7, 1.3),
  }
}
const patterns = [
  [
    [0, 0],
    [-0.21, 0.2],
    [0.21, 0.2],
    [-0.38, 0.42],
    [0.38, 0.42],
    [-0.22, 0.65],
    [0.22, 0.65],
    [0, 0.48],
  ],
  [
    [0, 0],
    [-0.16, 0.28],
    [0.16, 0.28],
    [-0.32, 0.56],
    [0, 0.56],
    [0.32, 0.56],
  ],
  Array.from({ length: 8 }, (_, i) => [
    0.36 * Math.cos((i * Math.PI) / 4),
    0.38 + 0.36 * Math.sin((i * Math.PI) / 4),
  ]),
]
export function drillWorld(mode: Drill, n: number, level: number, x: number) {
  const racks =
    mode === 'spare'
      ? [
          [1, 3],
          [2, 5],
          [1, 2],
        ]
      : mode === 'training'
        ? [[0], [3], [1, 2]]
        : [
            [0, 1, 2],
            [1, 2, 3, 4, 5],
            [0, 1, 2, 3, 4, 5],
          ]
  const w = createWorld(level, racks[n], x)
  if (mode === 'training') {
    if (n === 0) w.pins[0].radius *= 1.45
    if (n === 1) w.pins[0].x = -0.32
  }
  if (mode === 'pattern') {
    const pin = w.pins[0]
    w.pins = patterns[n].map(([x, z], id) => ({ ...pin, id, x, z: HEAD_PIN_Z + z }))
  }
  return w
}
export function objective(mode: Drill, n: number, w: PhysicsWorld) {
  const goals = mode === 'target' ? [[0], [5], [3]][n] : w.pins.map((p) => p.id)
  const title =
    mode === 'target'
      ? '击倒金色星星瓶'
      : mode === 'pattern'
        ? ['爱心', '三角', '圆环'][n] + ' · 击倒一半'
        : mode === 'spare'
          ? '清空剩余球瓶'
          : ['击中中央大瓶', '向左移位击中侧瓶', '一次击倒相邻两瓶'][n]
  return { title, goals, required: mode === 'pattern' ? Math.ceil(goals.length / 2) : goals.length }
}
export function direction(x: number, targets: Point[]) {
  const dx = targets.reduce((sum, p) => sum + p.x, 0) / (targets.length || 1) - x
  return Math.abs(dx) < 0.075
    ? '↑ 对准中间，直直划'
    : (dx < 0 ? '← 往左' : '→ 往右') +
        '移 ' +
        Math.min(4, Math.round(Math.abs(dx) * 10)) +
        ' 格，再直直划'
}
