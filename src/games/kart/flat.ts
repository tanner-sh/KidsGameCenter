import { courseFor } from './track.ts'
import { altitude, deck } from './festival'
import { boost, target } from './race.ts'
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
    draw(r, setup, _time, _quality, calm, outfit, echo) {
      const track = courseFor(r)
      const { at, width, wrap, gates } = track
      const airport = track.id === 'sky',
        bay = track.id === 'bay',
        night = track.id === 'grove'
      const victim = r.cars[0].item === '水花球' ? target(r, r.cars[0]) : null
      const car = r.cars[0],
        origin = at(car.s, car.x)
      const mid = setup && w / h >= 0.97 ? w * 0.72 : w * 0.5
      const ground = setup && w / h < 0.97 ? h * 0.43 : h * 0.823
      const sky = ctx.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, night ? '#302467' : '#6fcaff')
      sky.addColorStop(0.28, night ? '#e095ab' : '#c1f2ff')
      sky.addColorStop(0.29, airport ? '#fefaff' : night ? '#265772' : bay ? '#1bbadd' : '#7eb954')
      sky.addColorStop(1, airport ? '#9ccdfa' : night ? '#644178' : bay ? '#45dedb' : '#bbdb53')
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
      function kart(driver: number, d: number, x: number, id = 0) {
        const [u, v, t] = point(d, x)
        ctx.save()
        const driverCar = r.cars[id]
        const lift = setup || r.version < 3 ? 0 : id === -1 ? echo!.rise : altitude(track, driverCar)
        ctx.translate(u, v - lift * t * 0.49)
        if (id === -1) ctx.globalAlpha = 0.53
        ctx.scale(t, t)
        if (lift > 0 && driverCar?.air) {
          ctx.fillStyle = '#20d4cb'
          ctx.fillRect(-2.7, -0.93, 5.4, 0.24)
          ctx.fillStyle = '#ffc138'
          for (const side of [-1, 1]) ctx.fillRect(2.34 * side - 0.24, -0.93, 0.48, 0.24)
          if (driverCar.trick) icon('✨', 1.54, -1.19, 0.98)
        }
        ctx.fillStyle = '#39323a'
        for (const i of [-1, 1]) ctx.fillRect(i * 0.78 - 0.19, -0.56, 0.4, 0.63)
        ctx.fillStyle = id === -1 ? '#00e7ff' : ['#ffb12e', '#457ae8', '#fc6749'][driver]
        ctx.beginPath()
        ctx.roundRect(-0.8, -0.81, 1.6, 0.79, 0.21)
        ctx.fill()
        icon(id === -1 ? '🫧' : ['🐿️', '🐰', '🦔'][driver], 0, -0.52, 1.47)
        if (!id) {
          if (outfit.scarf) {
            ctx.fillStyle = { grove: '#9c50fc', valley: '#f66435', bay: '#2363b6', sky: '#f25a86' }[
              outfit.scarf
            ]
            ctx.fillRect(-0.63, -0.82, 1.26, 0.21)
          }
          if (outfit.sticker)
            icon({ valley: '🌼', bay: '🐳', grove: '⭐', sky: '🎈' }[outfit.sticker], 0, -0.07, 0.55)
          if (car.wing) icon('🪽', 1.1, -0.62, 0.91)
          if (car.shield || car.soda) icon('☂️', 0, -1.81, 1)
          if (!calm && boost(car) > 1) icon('💨', 0, 0.49, 0.82)
        } else if (id === victim?.id) {
          ctx.lineWidth = 0.11
          ctx.strokeStyle = '#fff037'
          ctx.beginPath()
          ctx.arc(0, -0.9, 1.33, 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.restore()
      }
      for (let d = 100; d >= -3; d--) {
        const s = car.s + d,
          metre = Math.floor(wrap(s)),
          edge = width(s)
        for (const side of [-1, 1]) {
          const [x, y, t] = point(d, side * (edge + 2))
          if (metre % 8 === 0)
            icon(
              airport
                ? metre % 32
                  ? '☁️'
                  : '🎈'
                : bay
                  ? metre % 32
                    ? '🚩'
                    : '⛵'
                  : night
                    ? metre % 16
                      ? '🍄'
                      : '🌳'
                    : '🌲',
              x,
              y,
              t * (bay ? 2.7 : 4.8),
            )
        }
        for (const inset of [0, 0.52]) {
          const [a, b] = point(d, -edge + inset),
            [c] = point(d, edge - inset)
          const [u, v] = point(d + 1, -edge + inset),
            [q] = point(d + 1, edge - inset)
          ctx.fillStyle = inset
            ? r.version >= 3 && deck(track, metre + 0.5)
              ? metre % 3
                ? '#b546c0'
                : '#ffe372'
              : airport
                ? '#9cb6f2'
                : night
                  ? '#ab8baa'
                  : track.wood(s)
                    ? metre % 2
                      ? '#e79b61'
                      : '#ffc585'
                    : Math.floor(s) % 2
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
        if (r.version >= 3) {
          for (const star of track.stars) {
            if (m !== star.s || d < 0) continue
            const pull = car.magnet ? Math.max(0, 1 - d / 10) : 0
            const [x, y, t] = point(d, star.x + (car.x - star.x) * pull)
            icon('⭐', x, y - t * 0.72, t * 1.23)
          }
          if (echo && echo.s - car.s > 1.65 && Math.floor(echo.s - car.s) === d)
            kart(car.driver, d, echo.x, -1)
        }
        for (const gate of gates) {
          if (m === gate.s) {
            for (const band of gate.bands) {
              const [x, y, t] = point(d, band.x)
              ctx.fillStyle = '#07b49c'
              ctx.fillRect(x - t * band.half, y - t * 0.24, band.half * t * 2, 0.3 * t)
            }
            const [x, y, t] = point(d, gate.x)
            icon('🔔', x, y - t, 2 * t)
          }
          if ([8, 13, 18].includes(gate.s - m)) {
            for (const band of gate.bands) {
              const [x, y, t] = point(d, band.x)
              ctx.strokeStyle = '#097c70'
              ctx.lineWidth = t * 0.4
              ctx.beginPath()
              ctx.moveTo(x - t, y)
              ctx.lineTo(x, y - t * 0.46)
              ctx.lineTo(x + t, y)
              ctx.stroke()
            }
          }
        }
        for (const supply of track.supplies)
          if (m === supply.s && (!supply.split || r.race)) {
            for (const lateral of supply.xs) {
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
            if (other.id && !other.finish && Math.floor(wrap(other.s - car.s + 3) - 3) === d)
              kart(other.driver, d, other.x, other.id)
      }
      kart(car.driver, 0, car.x)
    },
    dispose() {
      canvas.width = canvas.height = 1
    },
  }
}
