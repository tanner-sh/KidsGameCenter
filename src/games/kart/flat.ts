import { at, gates, width, wrap } from './track.ts'
import { boost } from './race.ts'
import type { View } from './scene.ts'

// The same race is playable with WebGL disabled, or while its context is unavailable.
export function renderRoad(canvas: HTMLCanvasElement): View {
  const ctx = canvas.getContext('2d')!
  let w = 1,
    h = 1
  return {
    resize(width, height, dpr) {
      w = width
      h = height
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    },
    draw(r, setup) {
      const car = r.cars[0],
        origin = at(car.s, car.x)
      const mid = setup && w / h >= 0.97 ? w * 0.72 : w * 0.5
      const ground = setup && w / h < 0.97 ? h * 0.43 : h * 0.823
      const sky = ctx.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, '#6fcaff')
      sky.addColorStop(0.28, '#c1f2ff')
      sky.addColorStop(0.29, '#7eb954')
      sky.addColorStop(1, '#bbdb53')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, w, h)
      const scale = Math.min(h * 0.173, w * 0.094)
      function point(d: number, x: number) {
        const p = at(car.s + d, x),
          f = 6 / (6 + d)
        const shift = (p.z - origin.z) * origin.dx - (p.x - origin.x) * origin.dz
        return [mid + shift * f * scale, 0.28 * h + (ground - 0.28 * h) * f, f * scale]
      }
      function icon(text: string, x: number, y: number, size: number) {
        ctx.font = size + 'px Arial'
        ctx.textAlign = 'center'
        ctx.fillText(text, x, y)
      }
      function kart(driver: number, d: number, x: number) {
        const [u, v, t] = point(d, x)
        ctx.save()
        ctx.translate(u, v)
        ctx.scale(t, t)
        ctx.fillStyle = '#39323a'
        for (const i of [-1, 1]) ctx.fillRect(i * 0.78 - 0.19, -0.56, 0.4, 0.63)
        ctx.fillStyle = ['#ffb12e', '#457ae8', '#fc6749'][driver]
        ctx.beginPath()
        ctx.roundRect(-0.8, -0.81, 1.6, 0.79, 0.21)
        ctx.fill()
        icon(['🐿️', '🐰', '🦔'][driver], 0, -0.52, 1.47)
        if (!d && boost(car) > 1) icon('💨', 0, 0.49, 0.82)
        ctx.restore()
      }
      for (let d = 100; d >= -3; d--) {
        const s = car.s + d,
          edge = width(s)
        for (const side of [-1, 1]) {
          const [x, y, t] = point(d, side * (edge + 2))
          if (Math.floor(wrap(s)) % 6 === 0) icon('🌲', x, y, t * 4.8)
        }
        for (const inset of [0, 0.52]) {
          const [a, b] = point(d, -edge + inset),
            [c] = point(d, edge - inset)
          const [u, v] = point(d + 1, -edge + inset),
            [q] = point(d + 1, edge - inset)
          ctx.fillStyle = inset
            ? Math.floor(s) % 2
              ? '#f7c889'
              : '#ffd291'
            : Math.floor(wrap(s) / 3) % 2
              ? '#fff9cd'
              : '#f66'
          ctx.beginPath()
          ctx.moveTo(a, b + 1)
          ctx.lineTo(c, b + 1)
          ctx.lineTo(q, v)
          ctx.lineTo(u, v)
          ctx.closePath()
          ctx.fill()
        }
        const m = Math.floor(wrap(s))
        for (const gate of gates) {
          if (m === gate.s) {
            const [x, y, t] = point(d, gate.x)
            ctx.fillStyle = '#07b49c'
            ctx.fillRect(x - t * gate.half, y - t * 0.24, gate.half * t * 2, 0.3 * t)
            icon('🔔', x, y - t, 2 * t)
          }
        }
        if (m === 280 || (m === 400 && r.race)) {
          for (const lateral of m === 280 ? [-4, -2, 0, 2, 4] : [2, 4]) {
            const [x, y, t] = point(d, lateral)
            icon('🎁', x, y, t * 1.3)
          }
        }
        if (!m) {
          const [x, y, t] = point(d, 0)
          icon('🏁', x, y - 1, t * 2)
        }
        if (!setup)
          for (const other of r.cars)
            if (other.id && !other.finish && Math.floor(other.s - car.s) === d)
              kart(other.driver, d, other.x)
      }
      kart(car.driver, 0, car.x)
    },
    dispose() {
      canvas.width = canvas.height = 1
    },
  }
}
