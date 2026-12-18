import * as T from 'three'
import { courseFor, type Course } from './track.ts'
import { group, toy, workshop } from './models.ts'
import { altitude } from './festival'
import { festivalRoad, glider, paceCar } from './flight'
import type { Echo } from './timeTrial'
import type { Outfit } from './series.ts'
import { scenery } from './valley.ts'
import { boost, target, type Race } from './race.ts'

export interface View {
  tail?: { x: number; y: number }
  resize(w: number, h: number, dpr: number): void
  draw(
    r: Race,
    setup: boolean,
    time: number,
    quality: number,
    calm: boolean,
    outfit: Outfit,
    echo?: Echo,
  ): void
  dispose(): void
}
function texture(shadow: boolean, dusk = false) {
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
    grad.addColorStop(0, dusk ? '#2d2571' : '#4da9f5')
    grad.addColorStop(0.4, dusk ? '#9663b4' : '#c2efff')
    grad.addColorStop(1, dusk ? '#ffc179' : '#fff8bd')
  }
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new T.CanvasTexture(sheet)
  t.colorSpace = T.SRGBColorSpace
  return t
}
export function renderCourse(canvas: HTMLCanvasElement): View {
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
    twilight = texture(false, true),
    blur = texture(true)
  scene.background = sky
  scene.fog = new T.FogExp2(0xc7effa, 0.0078)
  const sun = new T.DirectionalLight(0xffefd3, 2.14)
  sun.position.set(-44, 86, 32)
  scene.add(sun, new T.HemisphereLight(0xfffeff, 0xffd49f, 1.96))
  let current: Course | undefined
  let mapKit: ReturnType<typeof workshop> | undefined
  let update: ReturnType<typeof scenery>
  let road: ReturnType<typeof festivalRoad>
  const ghost = paceCar(kit, scene)
  const terrain = group(scene)
  const aim = new T.Mesh(
    new T.TorusGeometry(0.95, 0.061, 8, 32),
    new T.MeshBasicMaterial({ color: 0xfff38a, depthTest: false }),
  )
  aim.renderOrder = 2
  kit.resources.add(aim.geometry)
  kit.resources.add(aim.material)
  scene.add(aim)
  const wingColor = new T.MeshBasicMaterial({ color: 0xffdd70 })
  kit.resources.add(wingColor)
  const wing = group(scene)
  for (const sign of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const blade = new T.Mesh(new T.SphereGeometry(0.5, 10, 6), wingColor)
      kit.resources.add(blade.geometry)
      blade.position.set(sign * (1.12 + i * 0.084), 0.96 + i * 0.207, 0.68)
      blade.scale.set(0.8 + i * 0.16, 0.158, 0.16)
      blade.rotation.z = sign * 0.37
      wing.add(blade)
    }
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
    for (const side of [-1, 0, 1]) {
      const flash = new T.Mesh(new T.ConeGeometry(0.108, 1.57, 6), glow)
      kit.resources.add(flash.geometry)
      flash.rotation.x = Math.PI / 2
      flash.position.set(side * 0.68, 0.34, 1.83)
      jet.add(flash)
    }
    pivot.add(shade, guard, splash)
    const model = toy(kit, pivot, (i % 3) as 0 | 1 | 2, i)
    return { pivot, jet, guard, splash, shade, model, wings: glider(kit, model.base) }
  })
  const byDriver = [0, 1, 2].map((i) => racers.filter((r) => r.model.kind === i))
  let aspect = 1,
    w = 1,
    h = 1
  const tail = { x: 50, y: 85 },
    projected = new T.Vector3()
  const view = new T.Vector3(),
    focus = new T.Vector3()
  return {
    tail,
    resize(width, height, ratio) {
      w = Math.max(1, width)
      h = Math.max(1, height)
      aspect = w / h
      gl.setPixelRatio(ratio)
      gl.setSize(w, h, false)
    },
    draw(r, setup, time, quality, calm, outfit, echo) {
      const track = courseFor(r)
      if (track !== current) {
        terrain.clear()
        mapKit?.dispose()
        mapKit = workshop()
        update = scenery(mapKit, terrain, track)
        road = festivalRoad(mapKit, terrain, track)
        const night = track.id === 'grove'
        scene.background = night ? twilight : sky
        scene.fog = new T.FogExp2(night ? 0x9272bf : 0xc7effa, night ? 0.0105 : 0.0078)
        sun.color.set(night ? 0xffc7cb : 0xffefd3)
        sun.intensity = night ? 1.48 : 2.14
        current = track
      }
      const { at, wrap } = track
      const human = r.cars[0]
      const narrow = aspect < 0.97
      const d = setup ? track.preview : human.s
      update(d, time, quality, !r.race, calm, r.notes.firstTurn < 0 ? -1 : r.ticks - r.notes.firstTurn)
      road(human, d, time, r.version >= 3, calm)
      ghost.visible = false
      if (
        echo &&
        echo.s >= d &&
        echo.s - d < 95 &&
        (echo.s - d > 1.65 || Math.abs(human.x - echo.x) > 1.55)
      ) {
        const a = at(echo.s, echo.x)
        ghost.visible = true
        ghost.position.set(a.x, a.y + echo.rise + 0.035, a.z)
        ghost.rotation.set(Math.atan(a.slope), a.yaw, 0, 'YXZ')
      }
      const victim = human.item === '水花球' ? target(r, human) : undefined
      aim.visible = false
      wing.visible = false
      for (const kart of racers) kart.pivot.visible = false

      for (const c of r.cars) {
        if ((setup || c.finish) && c.id) continue
        const { pivot, model, guard, jet, splash, shade, wings } =
          byDriver[c.driver][Math.floor(c.id / 3)]
        const s = setup ? d : c.s
        if (!setup && c.id && wrap(s - d + 1.7) > 99) continue
        const pos = at(s, setup ? 0 : c.x)
        model.dress(c.id ? undefined : outfit)
        pivot.visible = true
        const height = !setup && r.version >= 3 ? altitude(track, c) : 0
        pivot.position.set(pos.x, pos.y + 0.035 + height, pos.z)
        shade.position.y = 0.037 - height
        shade.scale.setScalar(1 - height * 0.084)
        wings.visible = !setup && c.air > 0
        if (wings.visible) wings.scale.x = calm ? 1 : Math.min(1, c.air / 10, (c.span - c.air) / 10)
        const roll = c.trick ? (c.air - c.trick) / (c.span - c.trick) : 0
        model.base.rotation.z = calm || !wings.visible ? 0 : 0.43 * Math.sin(roll * Math.PI * 2)
        model.base.rotation.x = calm || !wings.visible ? 0 : 0.19 - (0.35 * c.air) / c.span
        pivot.rotation.order = 'YXZ'
        pivot.rotation.set(Math.atan(pos.slope), pos.yaw, 0, 'YXZ')
        if (victim === c) {
          aim.position.copy(pivot.position)
          aim.position.y += 1.24
          aim.visible = true
        }
        if (!c.id && c.wing) {
          wing.position.copy(pivot.position)
          wing.rotation.copy(pivot.rotation)
          wing.visible = true
        }
        const idle = calm ? 0 : Math.sin(time * 2.8)
        const swing = setup ? 0 : c.steer
        model.base.rotation.y = setup ? -0.13 + idle * 0.056 : -c.angle - c.slip
        model.frame.rotation.z = setup ? 0 : swing * 0.068 + c.slip * 0.21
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
        guard.visible = !!c.shield || !!c.soda
        splash.visible = !!c.warning || !!c.slow
        splash.position.set(
          c.targetX - c.x,
          c.warning ? 1 + c.warning * 0.09 : 1.7,
          c.warning ? c.warning * 0.16 : 0,
        )
        splash.scale.setScalar(c.warning ? 1.3 : 2.3)
        jet.visible = !calm && boost(c) > 1
        const single = c.wind > 0 && !(c.chainMask & (1 << (c.check === 1 ? 0 : c.check - 2)))
        jet.children[0].visible = jet.children[2].visible = !single
        jet.children[1].visible = single
        jet.scale.z = 1 + 0.11 * Math.sin(time * 37)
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
        const back = narrow ? Math.min(9, 5.8 / Math.max(0.48, aspect)) : 6.32
        const a = at(d - back, human.x * 0.81)
        const lead = at(d + 11 + human.speed * 0.25, human.x * 0.57)
        // Aim a little into the bend without losing the kart on a narrow screen.
        const dx = center.x - a.x,
          dz = center.z - a.z
        const along = ((lead.x - a.x) * dx + (lead.z - a.z) * dz) / (dx * dx + dz * dz)
        const look = Math.min(0.81, aspect * 0.43)
        const shake = calm ? 0 : human.bump * 0.004 * Math.sin(time * 52)
        camera.fov = (narrow ? 65 : 53) + (calm ? 0 : Math.max(0, boost(human) - 1) * 21)
        view.set(a.x, center.y + (narrow ? 5.2 : 3.69) + shake, a.z)
        focus.set(lead.x, center.y - (narrow ? 1.8 : 1.35) + (lead.y - center.y) * 0.65, lead.z)
        if (r.version >= 3) {
          const height = altitude(track, human)
          view.y += height * 0.93
          focus.y += height * 0.62
        }
        focus.x += (a.x + dx * along - lead.x) * (1 - look)
        focus.z += (a.z + dz * along - lead.z) * (1 - look)
        camera.position.copy(view)
        camera.lookAt(focus)
        if (narrow) camera.setViewOffset(w, h, 0, h * 0.062, w, h)
      }
      camera.updateProjectionMatrix()
      if (aim.visible) aim.quaternion.copy(camera.quaternion)
      gl.render(scene, camera)
      if (!setup && human.charge) {
        projected.set(0, 0.38, 1.34)
        byDriver[human.driver][0].model.base.localToWorld(projected).project(camera)
        tail.x = (1 + projected.x) * 50
        tail.y = (1 - projected.y) * 50
      }
    },
    dispose() {
      scene.clear()
      mapKit?.dispose()
      kit.dispose()
      for (const item of [floor, shadow, bubble, shield, sky, twilight, blur, spray, water, glow])
        item.dispose()
      gl.dispose()
    },
  }
}
