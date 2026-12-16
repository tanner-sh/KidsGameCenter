export type Point = { x: number; y: number }
type Track = Point & { id: number; t: number; vx: number; vy: number; open: boolean; moving: boolean }
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const clamp = (n: number) => Math.min(1, Math.max(0, n))
export function hits(a: Point, b: Point, o: Point, r: number) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const f = clamp(((o.x - a.x) * dx + (o.y - a.y) * dy) / (dx * dx + dy * dy || 1))
  return Math.hypot(o.x - a.x - dx * f, o.y - a.y - dy * f) <= r
}
const LEAD = 0.035
export function tracker() {
  let previous: Track[] = [],
    serial = 0
  return (hands: Point[][], t: number) => {
    const points = hands.map((h) => {
      const extended = [8, 12, 16, 20].filter((i) => dist(h[i], h[0]) > dist(h[i - 2], h[0]) * 1.07)
      const p = extended.length === 1 && extended[0] === 8 ? h[8] : h[9]
      return {
        x: clamp(0.5 + (0.5 - p.x) * 1.55),
        y: clamp(0.5 + (p.y - 0.5) * 1.5),
        open: extended.length > 0,
      }
    })
    // Match against predicted positions before smoothing. A missing frame breaks the stroke.
    const pairs = points
      .flatMap((p, i) =>
        previous.map((old) => {
          const dt = (t - old.t) / 1000
          return { i, old, dt, d: dist(p, { x: old.x + old.vx * dt, y: old.y + old.vy * dt }) }
        }),
      )
      .sort((a, b) => a.d - b.d)
    const matches = new Map<number, Track>(),
      used = new Set<number>()
    for (const { i, old, dt, d } of pairs)
      if (dt > 0 && dt < 0.2 && d < 0.42 && !used.has(old.id) && !matches.has(i)) {
        matches.set(i, old)
        used.add(old.id)
      }
    previous = points.map((p, i) => {
      const old = matches.get(i)
      if (!old || !p.open || !old.open) return { ...p, t, id: ++serial, vx: 0, vy: 0, moving: false }
      const dt = (t - old.t) / 1000
      // One Euro filter: low-pass velocity, then increase cutoff during a swipe.
      const alpha = (hz: number) => 1 / (1 + 1 / (2 * Math.PI * hz * dt))
      const vx = old.vx + alpha(3) * ((p.x - old.x) / dt - old.vx),
        vy = old.vy + alpha(3) * ((p.y - old.y) / dt - old.vy)
      const k = alpha(1.8 + 6 * Math.hypot(vx, vy))
      return {
        id: old.id,
        t,
        open: true,
        vx,
        vy,
        x: old.x + k * (p.x - old.x),
        y: old.y + k * (p.y - old.y),
        moving: (dist(p, old) * k) / dt > 0.21,
      }
    })
    // Look ahead a few ms to offset camera + inference latency.
    return previous.filter((p) => p.open).map((p) => ({ ...p, x: clamp(p.x + p.vx * LEAD), y: clamp(p.y + p.vy * LEAD) }))
  }
}
