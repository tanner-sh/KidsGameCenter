import type { Point } from './tracking'
import { compact } from './physics.ts'

export type Stroke = { speed?: number; color: string; points: (Point & { t: number })[]; live: boolean }
type Drop = {
  shape: number
  x: number
  y: number
  vx: number
  vy: number
  w: number
  age: number
  life: number
  color: string
}
type Label = { x: number; y: number; age: number; color: string; text: string; size: number }
type Flash = { x: number; y: number; dx: number; dy: number; len: number; age: number }
type Ring = { x: number; y: number; r: number; age: number; color: string }
type Stain = { x: number; y: number; age: number; color: string; size: number; seed: number }

export const TEXT_LIFE = 0.85
const FLASH_LIFE = 0.16,
  RING_LIFE = 0.35,
  STAIN_LIFE = 4,
  GRAVITY = 1100,
  TAIL = 0.19
const SKIN_COLORS: Record<string, string> = {
  星光: '#ffd225',
  冰晶: '#35ddff',
  樱花: '#ff73cb',
  火焰: '#ff5423',
  清晰: '#0072b2',
}
const easeOutBack = (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2

export type CutInfo = {
  speed?: number
  kind?: number
  x: number
  y: number
  r: number
  color: string
  dx: number
  dy: number
  len: number
  combo: number
}
// Visual feedback only: nothing here affects scoring or physics. Everything is pooled in plain arrays.
export function createFx(o: { particles: () => number; tier: () => number; calm: boolean }) {
  let drops: Drop[] = [],
    labels: Label[] = [],
    flashes: Flash[] = [],
    rings: Ring[] = [],
    stains: Stain[] = []
  const stainCap = () => [3, 6, 12][o.tier()] ?? 6
  const fx = {
    // Set when the stain layer must be repainted.
    dirty: true,
    get stainsActive() {
      return this.dirty || stains.length > 0
    },
    clear() {
      drops = []
      labels = []
      flashes = []
      rings = []
      stains = []
      this.dirty = true
    },
    text(x: number, y: number, text: string, color: string, size = 1) {
      labels.push({ x, y, age: 0, color, text, size })
    },
    // Juice sprays out to both sides of the blade, flash along the cut, and a ring on streaks.
    cut(c: CutInfo, text: string) {
      const nx = -c.dy / c.len,
        ny = c.dx / c.len
      const q = o.particles()
      const n = Math.min(26, Math.round((7 + c.combo * 2) * q * (o.calm ? 0.4 : 1)))
      for (let j = 0; j < n; j++) {
        const side = j % 2 ? 1 : -1,
          speed = 100 + Math.random() * 240 + Math.min(140, (c.speed ?? 1) * 45),
          spread = (Math.random() - 0.5) * 1.1
        const dirx = nx * side + (c.dx / c.len) * spread,
          diry = ny * side + (c.dy / c.len) * spread
        drops.push({
          x: c.x + dirx * c.r * 0.2,
          y: c.y + diry * c.r * 0.2,
          vx: dirx * speed,
          vy: diry * speed - 90,
          w: 1.6 + Math.random() * 3.4,
          age: 0,
          life: 0.45 + Math.random() * 0.35,
          shape: j % 3 === 0 ? (c.kind ?? -1) : -1,
          color:
            c.kind === 7
              ? j % 3
                ? '#fff'
                : '#8c4931'
              : c.kind === 0 && j % 3 === 0
                ? '#46282d'
                : c.color,
        })
      }
      if (drops.length > 220 * q) drops.splice(0, drops.length - Math.floor(220 * q))
      if (!o.calm) {
        flashes.push({ x: c.x, y: c.y, dx: c.dx / c.len, dy: c.dy / c.len, len: c.r * 1.5, age: 0 })
        if (c.combo >= 3) rings.push({ x: c.x, y: c.y, r: c.r, age: 0, color: c.color })
      }
      this.text(c.x, c.y - c.r, text, c.color, 1 + Math.min(c.combo, 10) * 0.045)
      if (stains.length < stainCap())
        stains.push({
          x: c.x,
          y: c.y,
          age: 0,
          color: c.color,
          size: c.r * (0.9 + Math.random() * 0.5),
          seed: Math.random() * 9,
        })
      this.dirty = true
    },
    // `dt` follows game time (slowed by hit-stop), `real` is wall time for stains.
    update(dt: number, real: number) {
      for (const d of drops) {
        d.age += dt
        d.vy += GRAVITY * dt
        d.x += d.vx * dt
        d.y += d.vy * dt
      }
      compact(drops, (d) => d.age < d.life)
      for (const l of labels) l.age += dt
      compact(labels, (l) => l.age < TEXT_LIFE)
      for (const f of flashes) f.age += dt
      compact(flashes, (f) => f.age < FLASH_LIFE)
      for (const r of rings) r.age += dt
      compact(rings, (r) => r.age < RING_LIFE)
      const before = stains.length
      for (const s of stains) s.age += real
      compact(stains, (s) => s.age < STAIN_LIFE)
      if (before) this.dirty = true
    },
    paint(
      c: CanvasRenderingContext2D,
      v: { w: number; r: number; now: number; strokes: Iterable<Stroke>; skin: string },
    ) {
      c.lineCap = c.lineJoin = 'round'
      c.textAlign = 'center'
      for (const r of rings) {
        const t = r.age / RING_LIFE
        c.globalAlpha = 0.7 * (1 - t)
        c.strokeStyle = r.color
        c.lineWidth = 7 * (1 - t) + 1
        c.beginPath()
        c.arc(r.x, r.y, r.r * (0.7 + t * 1.6), 0, Math.PI * 2)
        c.stroke()
      }
      for (const f of flashes) {
        const t = f.age / FLASH_LIFE,
          reach = f.len * (0.5 + t)
        c.globalAlpha = 1 - t
        c.strokeStyle = 'white'
        c.lineWidth = 12 * (1 - t) + 2
        c.beginPath()
        c.moveTo(f.x - f.dx * reach, f.y - f.dy * reach)
        c.lineTo(f.x + f.dx * reach, f.y + f.dy * reach)
        c.stroke()
      }
      // Drops are short streaks along their velocity.
      for (const d of drops) {
        const fade = 1 - d.age / d.life
        c.globalAlpha = Math.min(1, fade * 1.6)
        c.strokeStyle = d.color
        c.lineWidth = d.w * (0.4 + 0.6 * fade)
        c.beginPath()
        if ([0, 1, 4, 5, 7].includes(d.shape)) {
          c.save()
          c.translate(d.x, d.y)
          c.rotate(d.age * d.vx * 0.03)
          c.fillStyle = d.color
          if (d.shape === 0) c.ellipse(0, 0, 2, 5, 0, 0, 2 * Math.PI)
          if (d.shape === 1) {
            c.arc(0, 0, 9, 0, 2)
            c.stroke()
            c.globalAlpha *= 0.25
          }
          if (d.shape === 4 || d.shape === 7) {
            c.moveTo(-5, -3)
            c.lineTo(2, -6)
            c.lineTo(4, 6)
            c.closePath()
          }
          if (d.shape === 5) {
            c.moveTo(0, 6)
            c.bezierCurveTo(-15, -3, -4, -10, 0, -4)
            c.bezierCurveTo(4, -10, 15, -3, 0, 6)
          }
          c.fill()
          c.restore()
          continue
        }
        c.moveTo(d.x, d.y)
        c.lineTo(d.x - d.vx * 0.02, d.y - d.vy * 0.02)
        c.stroke()
      }
      c.globalAlpha = 1
      for (const l of labels) {
        const t = l.age / TEXT_LIFE,
          pop = Math.min(1, l.age / 0.14)
        c.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4
        const size = Math.min(40, v.r * 0.66) * l.size * (o.calm ? 1 : 0.55 + 0.45 * easeOutBack(pop))
        c.font = 'bold ' + size + 'px system-ui'
        c.lineWidth = 6
        c.strokeStyle = '#753124'
        c.fillStyle = '#fffadd'
        const x = Math.max(65, Math.min(v.w - 65, l.x)),
          y = l.y - l.age * 80
        c.strokeText(l.text, x, y)
        c.fillText(l.text, x, y)
      }
      c.globalAlpha = 1
      for (const s of v.strokes) trail(c, s, v.skin, v.now)
    },
    paintStains(c: CanvasRenderingContext2D) {
      for (const s of stains) {
        c.globalAlpha = 0.4 * (1 - s.age / STAIN_LIFE)
        c.fillStyle = s.color
        c.beginPath()
        c.ellipse(s.x, s.y, s.size, s.size * 0.8, s.seed, 0, Math.PI * 2)
        for (let j = 0; j < 5; j++) {
          const a = s.seed + j * 1.3,
            d = s.size * (1 + (j % 3) * 0.35)
          c.moveTo(s.x + Math.cos(a) * d + s.size * 0.18, s.y + Math.sin(a) * d)
          c.arc(
            s.x + Math.cos(a) * d,
            s.y + Math.sin(a) * d,
            s.size * (0.12 + (j % 2) * 0.08),
            0,
            Math.PI * 2,
          )
        }
        c.fill()
      }
      c.globalAlpha = 1
      this.dirty = false
    },
  }
  return fx
}

// A smooth tapered blade trail. A wide translucent underlay replaces shadowBlur, which is slow on low-end GPUs.
function trail(c: CanvasRenderingContext2D, s: Stroke, skin: string, now: number) {
  const pts = s.points,
    color = SKIN_COLORS[skin] || s.color
  for (let j = 1; j < pts.length; j++) {
    const a = pts[j - 1],
      p = pts[j]
    const age = Math.min(1, (now - p.t) / TAIL),
      width = 3 + Math.min(17, (s.speed || 1) * 6) * (1 - age) ** 0.7 + 2 * (1 - age)
    // Curve through segment midpoints so fast swipes do not look polygonal.
    const m0 = j > 1 ? { x: (pts[j - 2].x + a.x) / 2, y: (pts[j - 2].y + a.y) / 2 } : a,
      m1 = { x: (a.x + p.x) / 2, y: (a.y + p.y) / 2 }
    const end = j === pts.length - 1 ? p : m1
    c.beginPath()
    c.moveTo(m0.x, m0.y)
    c.quadraticCurveTo(a.x, a.y, end.x, end.y)
    c.globalAlpha = 0.25 * (1 - age * 0.6)
    c.strokeStyle = color
    c.lineWidth = width * 2.2
    c.stroke()
    c.globalAlpha = 1 - age * 0.5
    c.strokeStyle = skin === '彩虹' ? 'hsl(' + ((now * 190 + j * 15) % 360) + ' 100% 60%)' : color
    c.lineWidth = width
    c.stroke()
    c.strokeStyle = 'white'
    c.lineWidth = width * 0.38
    c.stroke()
  }
  c.globalAlpha = 1
  const p = pts.at(-1)
  if (p && s.live) {
    c.fillStyle = color
    c.strokeStyle = 'white'
    c.lineWidth = 3
    c.beginPath()
    c.arc(p.x, p.y, 10, 0, Math.PI * 2)
    c.fill()
    c.stroke()
  }
}
