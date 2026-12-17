// Control points also used by docs/kart/track.svg. X/Z is the map plane, +offset is driver's right.
export const length = 720
export const checks = [220, 280, 400, 600, length]
export const gates = [
  { s: checks[0], x: 0, half: 4.9 },
  { s: checks[2], x: -3, half: 3 },
  { s: checks[3], x: 0, half: 3.7 },
]
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi))
export const wrap = (s: number) => ((s % length) + length) % length
export function width(s: number) {
  const d = wrap(s)
  return 6 + 2 * Math.max(0, 1 - Math.min(d, length - d, Math.abs(d - 400)) / 42)
}

function buildPath() {
  const samples = [{ x: 615, z: 390, s: 0 }]
  for (const [x1, z1, x2, z2, x3, z3] of [
    [680, 390, 755, 390, 820, 390],
    [1037, 390, 1037, 104, 820, 104],
    [641, 104, 670, 234, 530, 234],
    [398, 234, 380, 100, 238, 100],
    [42, 100, 28, 390, 237, 390],
    [363, 390, 489, 390, 615, 390],
  ]) {
    const p = samples.at(-1)!
    for (let i = 1; i <= 600; i++) {
      const t = i / 600,
        u = 1 - t
      const x = p.x * u ** 3 + 3 * x1 * u * u * t + 3 * x2 * u * t * t + x3 * t ** 3
      const z = p.z * u ** 3 + 3 * z1 * u * u * t + 3 * z2 * u * t * t + z3 * t ** 3
      const a = samples.at(-1)!
      samples.push({ x, z, s: a.s + Math.hypot(x - a.x, z - a.z) })
    }
  }
  const k = length / samples.at(-1)!.s,
    points: { x: number; y: number; z: number; dx: number; dz: number; curve: number }[] = []
  let i = 1
  // One uniformly spaced sample per metre, with a gentle climb in the pine woods.
  for (let m = 0; m < length; m++) {
    while (samples[i].s * k < m) i++
    const a = samples[i - 1],
      b = samples[i],
      f = (m / k - a.s) / (b.s - a.s)
    const y =
      1.2 * Math.sin((2 * Math.PI * m) / length) +
      3.4 * (1 + Math.cos(Math.PI * clamp((m - 442) / 144, -1, 1)))
    points.push({
      x: k * (a.x + f * (b.x - a.x) - 530),
      z: k * (a.z + f * (b.z - a.z) - 245),
      y,
      dx: 0,
      dz: 0,
      curve: 0,
    })
  }
  points.forEach((p, i) => {
    const a = points[wrap(i - 1)],
      b = points[wrap(i + 1)],
      d = Math.hypot(b.x - a.x, b.z - a.z)
    p.dx = (b.x - a.x) / d
    p.dz = (b.z - a.z) / d
  })
  points.forEach((p, i) => {
    const a = points[wrap(i - 2)],
      b = points[wrap(i + 2)]
    p.curve = (a.dx * b.dz - a.dz * b.dx) / 4
  })
  return points
}
const path = buildPath()
export const curvature = (s: number) => path[wrap(Math.round(s))].curve
export function at(s: number, lateral = 0) {
  const d = wrap(s),
    i = Math.floor(d),
    f = d - i,
    a = path[i],
    b = path[(i + 1) % length]
  const dx = a.dx + (b.dx - a.dx) * f,
    dz = a.dz + (b.dz - a.dz) * f
  return {
    x: a.x + (b.x - a.x) * f - dz * lateral,
    z: a.z + (b.z - a.z) * f + dx * lateral,
    y: a.y + (b.y - a.y) * f,
    dx,
    dz,
    yaw: Math.atan2(-dx, -dz),
    slope: b.y - a.y,
  }
}
