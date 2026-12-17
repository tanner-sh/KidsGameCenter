import * as T from 'three'
import { at, wrap } from './track.ts'
import { group, toy, workshop } from './models.ts'
import { valley } from './valley.ts'
import { boost, readyTicks, type Race } from './race.ts'

export interface View {
  resize(w: number, h: number, dpr: number): void
  draw(r: Race, setup: boolean, time: number, quality: number, calm: boolean): void
  dispose(): void
}
function texture(shadow: boolean) {
  const sheet = document.createElement('canvas')
  sheet.width = 128
  sheet.height = 128
  const g = sheet.getContext('2d')!
  const grad = shadow
    ? g.createRadialGradient(64, 64, 0, 64, 64, 64)
    : g.createLinearGradient(0, 0, 0, 128)
  if (shadow) {
    grad.addColorStop(0, '#30233de0')
    grad.addColorStop(0.61, '#422837aa')
    grad.addColorStop(1, '#42283700')
  } else {
    grad.addColorStop(0, '#4da9f5')
    grad.addColorStop(0.4, '#c2efff')
    grad.addColorStop(1, '#fff8bd')
  }
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new T.CanvasTexture(sheet)
  t.colorSpace = T.SRGBColorSpace
  return t
}
export function renderValley(canvas: HTMLCanvasElement): View {
  const gl = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(53, 1, 0.12, 465),
    kit = workshop()
  const sky = texture(false),
    blur = texture(true)
  scene.background = sky
  scene.fog = new T.FogExp2(0xc7effa, 0.0078)
  const sun = new T.DirectionalLight(0xffefd3, 2.14)
  sun.position.set(-44, 86, 32)
  scene.add(sun, new T.HemisphereLight(0xfffeff, 0xffd49f, 1.96))
  const update = valley(kit, scene)
  const floor = new T.PlaneGeometry(3.46, 4.14)
  const shadow = new T.MeshBasicMaterial({ map: blur, transparent: true, depthWrite: false })
  const bubble = new T.SphereGeometry(1.59, 20, 12)
  const shield = new T.MeshPhongMaterial({
    color: 0x57ffee,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  })
  const spray = new T.SphereGeometry(0.22, 8, 8)
  const water = new T.MeshPhongMaterial({ color: 0x3baeff })
  const glow = new T.MeshBasicMaterial({ color: 0x77ffed })
  const racers = Array.from({ length: 6 }, (_, i) => {
    const pivot = group(scene)
    const shade = new T.Mesh(floor, shadow)
    shade.rotation.x = -Math.PI / 2
    shade.position.set(0.13, 0.037, 0.14)
    const guard = new T.Mesh(bubble, shield)
    guard.position.y = 1.19
    const splash = new T.Mesh(spray, water)
    const jet = group(pivot)
    for (const side of [-1, 1]) {
      const flash = new T.Mesh(new T.ConeGeometry(0.108, 1.57, 6), glow)
      kit.resources.add(flash.geometry)
      flash.rotation.x = Math.PI / 2
      flash.position.set(side * 0.68, 0.34, 1.83)
      jet.add(flash)
    }
    pivot.add(shade, guard, splash)
    return { pivot, jet, guard, splash, shade, model: toy(kit, pivot, (i % 3) as 0 | 1 | 2, i) }
  })
  const byDriver = [0, 1, 2].map((i) => racers.filter((r) => r.model.kind === i))
  let aspect = 1,
    w = 1,
    h = 1
  const view = new T.Vector3(),
    focus = new T.Vector3()
  return {
    resize(width, height, ratio) {
      w = Math.max(1, width)
      h = Math.max(1, height)
      aspect = w / h
      gl.setPixelRatio(ratio)
      gl.setSize(w, h, false)
    },
    draw(r, setup, time, quality, calm) {
      const human = r.cars[0]
      const narrow = aspect < 0.97
      const d = setup ? 247 : human.s
      update(d, time, quality, !r.race, calm)
      for (const kart of racers) kart.pivot.visible = false
      const used = [0, 0, 0]
      for (const c of r.cars) {
        if ((setup || c.finish) && c.id) continue
        const { pivot, model, guard, jet, splash, shade } = byDriver[c.driver][used[c.driver]++]
        const s = setup ? d : c.s
        if (!setup && c.id && wrap(s - d + 1.7) > 99) continue
        const pos = at(s, setup ? 0 : c.x)
        pivot.visible = true
        pivot.position.set(pos.x, pos.y + 0.035, pos.z)
        pivot.rotation.order = 'YXZ'
        pivot.rotation.set(Math.atan(pos.slope), pos.yaw, 0, 'YXZ')
        const idle = calm ? 0 : Math.sin(time * 2.8)
        const swing = setup ? 0 : c.steer
        model.base.rotation.y = setup ? -0.13 + idle * 0.056 : -c.angle - c.slip
        model.frame.rotation.z = setup ? 0 : swing * 0.068
        model.frame.position.y = setup ? 0.015 * idle : calm ? 0 : Math.sin(s * 1.4) * 0.012
        model.head.rotation.y = -swing * 0.29 + (setup ? -0.19 + idle * 0.085 : 0)
        model.head.rotation.z = swing * 0.106 + idle * 0.026
        model.accent.rotation.z = 0.32 * swing + idle * 0.055
        model.accent.rotation.x =
          model.kind === 1 ? c.speed * 0.024 + 0.05 * idle : model.kind === 2 ? 0.12 * idle : 0
        for (const wheel of model.wheels) {
          wheel.rotation.order = 'YXZ'
          wheel.rotation.y = wheel.position.z < 0 ? -swing * 0.42 : 0
          wheel.rotation.x = -s / 0.36
        }
        guard.visible = !!c.shield
        splash.visible = !!c.warning || !!c.slow
        splash.position.set(
          c.targetX - c.x,
          c.warning ? 1 + c.warning * 0.09 : 1.7,
          c.warning ? c.warning * 0.16 : 0,
        )
        splash.scale.setScalar(c.warning ? 1.3 : 2.3)
        jet.visible = !calm && (boost(c) > 1 || c.charge >= readyTicks)
        jet.scale.z = c.charge >= readyTicks ? 0.71 : 1 + 0.11 * Math.sin(time * 37)
        shade.visible = quality > 0 || !c.id
      }
      const center = at(d, setup ? 0 : human.x)
      camera.clearViewOffset()
      camera.aspect = aspect
      if (setup) {
        const far = narrow ? Math.max(7.8, 4.35 / aspect) : Math.max(5.54, 6.74 / aspect)
        const a = at(d + far * 0.93, far * 0.42)
        camera.fov = 42
        camera.position.set(a.x, center.y + 2.28, a.z)
        camera.lookAt(center.x, center.y + 1.23, center.z)
        camera.setViewOffset(w, h, narrow ? 0 : -w * 0.217, narrow ? h * 0.2 : 0, w, h)
      } else {
        const back = narrow ? Math.min(9, 5.8 / Math.max(0.48, aspect)) : 5.96
        const a = at(d - back, human.x * 0.81)
        const lead = at(d + 11 + human.speed * 0.25, human.x * 0.57)
        // Aim a little into the bend without losing the kart on a narrow screen.
        const dx = center.x - a.x,
          dz = center.z - a.z
        const along = ((lead.x - a.x) * dx + (lead.z - a.z) * dz) / (dx * dx + dz * dz)
        const look = Math.min(0.75, aspect * 0.38)
        const shake = calm ? 0 : human.bump * 0.004 * Math.sin(time * 52)
        camera.fov = (narrow ? 65 : 53) + (calm ? 0 : Math.max(0, boost(human) - 1) * 21)
        view.set(a.x, center.y + (narrow ? 5 : 3.43) + shake, a.z)
        focus.set(lead.x, center.y - (narrow ? 1.8 : 1.35) + (lead.y - center.y) * 0.65, lead.z)
        focus.x += (a.x + dx * along - lead.x) * (1 - look)
        focus.z += (a.z + dz * along - lead.z) * (1 - look)
        camera.position.copy(view)
        camera.lookAt(focus)
        if (narrow) camera.setViewOffset(w, h, 0, h * 0.062, w, h)
      }
      camera.updateProjectionMatrix()
      gl.render(scene, camera)
    },
    dispose() {
      scene.clear()
      kit.dispose()
      for (const item of [floor, shadow, bubble, shield, sky, blur, spray, water, glow]) item.dispose()
      gl.dispose()
    },
  }
}
