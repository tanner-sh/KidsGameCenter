import * as T from 'three'
import { deck, rampLength } from './festival'
import { group, type Workshop } from './models'
import type { Course } from './track'
import type { Car } from './race'

// Use the same metre samples as the road. Each panel slopes up to the next panel.
export function festivalRoad(kit: Workshop, world: T.Group, track: Course) {
  const { part: p, pack } = kit
  const root = group(world)
  for (const end of track.ramps) {
    const ramp = group(root)
    for (let i = 0; i < rampLength; i++) {
      const s = end - rampLength + i
      const low = deck(track, s),
        high = deck(track, s + 1)
      const a = track.at(s + 0.5),
        w = track.width(s)
      const panel = group(ramp, a.x, a.y + (high + low) / 2 + 0.035, a.z)
      panel.rotation.set(Math.atan(a.slope + high - low), a.yaw, 0, 'YXZ')
      p(panel, 'box', i % 2 ? 0xc044b3 : 0x953cbb, 0, -0.067, 0, w * 2, 0.13, 1.2)
      for (const side of [-1, 1]) {
        p(panel, 'box', 0xffc225, side * (w - 0.32), 0, 0, 0.64, 0.04, 1.2)
        if (i % 3 === 1)
          for (const lane of [-1, 0, 1]) {
            p(panel, 'box', 0xfff6c2, lane * 3.33 + side * 0.7, 0.048, 0, 1.79, 0.06, 0.51).rotation.y =
              -side * 0.52
          }
        if (i === rampLength - 1) {
          p(panel, 'log', 0xfef6eb, side * w, 0.2, 0, 0.16, 2.8, 0.16)
          p(panel, 'soft', 0xffbb17, side * w, 1.6, 0, 0.56, 0.56, 0.56).rotation.z = Math.PI / 4
        }
      }
    }
    pack(ramp, true)
  }
  const shape = new T.Shape()
  for (let j = 0; j < 10; j++) {
    const a = (Math.PI * j) / 5,
      radius = j % 2 ? 0.265 : 0.53
    const x = radius * Math.sin(a),
      y = radius * Math.cos(a)
    if (!j) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  const star = new T.ExtrudeGeometry(shape, {
    depth: 0.13,
    bevelSegments: 2,
    bevelSize: 0.07,
    bevelThickness: 0.055,
  })
  star.center()
  const gold = new T.MeshPhongMaterial({ color: 0xffcc17, emissive: 0x904500, shininess: 45 })
  const light = new T.MeshBasicMaterial({ color: 0xfffa97 })
  for (const resource of [star, gold, light]) kit.resources.add(resource)
  const stars = track.stars.map(({ s, x }) => {
    const gem = group(root)
    gem.add(new T.Mesh(star, gold))
    const face = new T.Mesh(star, light)
    face.scale.setScalar(0.71)
    face.position.z = 0.043
    gem.add(face)
    return { s, x, gem }
  })
  return (c: Car, d: number, time: number, enabled: boolean, calm: boolean) => {
    root.visible = enabled
    if (!enabled) return
    for (const { s, x, gem } of stars) {
      const gap = track.wrap(s - d)
      gem.visible = gap > 0 && gap < 90
      if (!gem.visible) continue
      const pull = c.magnet ? Math.max(0, 1 - gap / 10) : 0
      const a = track.at(s, x + (c.x - x) * pull)
      gem.position.set(a.x, a.y + 1.12 + (calm ? 0 : Math.sin(time * 4 + s) * 0.14), a.z)
      gem.rotation.set(0, a.yaw + (calm ? 0 : Math.sin(time * 3 + s) * 0.62), 0.14, 'YXZ')
    }
  }
}

export function glider(kit: Workshop, base: T.Group) {
  const wings = group(base, 0, 0.88)
  const { part: p } = kit
  for (const side of [-1, 1]) {
    const sail = group(wings)
    sail.rotation.z = side * 0.17
    for (let j = 0; j < 5; j++) {
      const offset = 0.8 + j * 0.51
      p(
        sail,
        'soft',
        [0xffbf32, 0xff4c67, 0xfffad4, 0x13bdb1, 0xffce30][j],
        side * offset,
        0,
        -0.18 + j * 0.12,
        0.54,
        0.12,
        2.02 - j * 0.22,
      )
    }
    p(sail, 'log', 0x244f80, side * 1.83, 0.05, -0.72, 0.12, 2.86, 0.12).rotation.set(
      0,
      -side * 0.424,
      Math.PI / 2,
      'YXZ',
    )
    p(sail, 'ball', 0xf9405d, side * 3.18, 0.05, -0.08, 0.31)
  }
  kit.pack(wings, true)
  return wings
}

// The pace car is visual only and never participates in collisions or item targeting.
export function paceCar(kit: Workshop, scene: T.Scene) {
  const root = group(scene)
  const { part: p } = kit
  p(root, 'soft', 0xffffff, 0, 0.59, 0, 1.71, 0.78, 2.34)
  p(root, 'ball', 0xffffff, 0, 1.35, 0, 1.41, 1.51, 1.41)
  for (const side of [-1, 1]) {
    p(root, 'ball', 0xffffff, 0.47 * side, 1.96, 0, 0.51)
    for (const z of [-1, 1])
      p(root, 'tire', 0xffffff, 0.88 * side, 0.37, 0.8 * z, 0.7, 0.41, 0.7).rotation.z = Math.PI / 2
  }
  const mesh = kit.pack(root, true)
  const material = new T.MeshPhongMaterial({
    color: 0x1cdbf7,
    emissive: 0x075eac,
    opacity: 0.52,
    transparent: true,
    depthWrite: false,
  })
  kit.resources.add(material)
  mesh.material = material
  return root
}
