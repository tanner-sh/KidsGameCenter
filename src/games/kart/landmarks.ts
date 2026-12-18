import * as T from 'three'
import { airfield } from './airfield.ts'
import { group, type Workshop } from './models.ts'
import type { Course } from './track.ts'

export type Anchor = (root: T.Object3D, s: number, x?: number, h?: number) => T.Group

// Keep only moving parts separate. Static miniature scenery is batched by landmark.
export function landmarks(
  kit: Workshop,
  world: T.Group,
  track: Course,
  anchor: Anchor,
  roll: () => number,
) {
  const { part: p, pack } = kit
  const flags = Array.from({ length: 6 }, (_, i) => {
    const root = anchor(world, 12 + i * 7, (track.width(12 + i * 7) + 0.24) * (i % 2 ? 1 : -1))
    p(root, 'log', 0x8c5035, 0, 1.55, 0, 0.11, 1.8, 0.11)
    p(root, 'ball', 0xffcb51, 0, 2.53, 0, 0.23)
    pack(root, true)
    const flag = group(root, i % 2 ? -0.51 : 0.51, 2.08)
    p(flag, 'box', 0xfff3ab, 0, 0, 0, 0.95, 0.56, 0.05)
    p(flag, 'box', 0xffbf31, 0, 0, 0, 0.74, 0.38, 0.066)
    const mesh = pack(flag, true)
    const material = mesh.material.clone()
    kit.resources.add(material)
    mesh.material = material
    return { flag, material }
  })
  const animate =
    track.id === 'sky'
      ? airfield(kit, world, track, anchor)
      : track.id === 'bay'
        ? bay()
        : track.id === 'grove'
          ? grove()
          : creek()
  return (t: number, tier: number, calm: boolean, turned: number) => {
    const time = calm ? 0 : t
    flags.forEach(({ flag, material }, i) => {
      const lit = turned >= i * 5
      flag.rotation.y = 0.2 + Math.sin(time * 3 + i) * 0.14
      material.color.set(lit ? 0xffffff : 0x41c5ac)
      material.emissive.set(lit && !calm && turned < i * 5 + 18 ? 0x664419 : 0)
    })
    animate(time, tier)
  }
  function creek() {
    const mill = anchor(world, track.gates[0].s - 2, -13)
    const house = group(mill)
    p(house, 'box', 0xffe4a6, 0, 2.9, 0, 6.5, 6, 6.4)
    for (const side of [-1, 1]) {
      p(house, 'box', 0xda562d, side * 1.96, 6.63, 0, 5.1, 0.62, 7.6).rotation.z = -side * 0.61
      p(house, 'box', 0x39676a, side * 1.3, 4.7, 3.22, 1.36, 1.37, 0.18)
    }
    p(house, 'box', 0x5dced3, 0, 0.035, 7, 8, 0.19, 18)
    pack(house)
    const wheel = group(mill, 0, 2.72, 3.96)
    p(wheel, 'ring', 0x8c4f24, 0, 0, 0, 5.95, 5.95, 2.1)
    for (let i = 0; i < 12; i++) {
      const spoke = group(wheel)
      spoke.rotation.z = (i * Math.PI) / 6
      p(spoke, 'box', 0xd88642, 0, 1.32, 0, 0.25, 2.71, 0.36)
      p(spoke, 'box', 0xffbc5c, 0, 2.7, 0, 0.52, 0.27, 1.15)
    }
    p(wheel, 'ball', 0x6b4134, 0, 0, 0.22, 0.98)
    pack(wheel)

    const foam = group(mill, 0, 0.15, 4.9)
    for (let i = 0; i < 23; i++)
      p(
        foam,
        'bud',
        i % 3 ? 0xe1fff4 : 0x74ddf5,
        (roll() - 0.5) * 5,
        roll() * 0.68,
        roll() * 2,
        0.12 + roll() * 0.24,
      )
    pack(foam, true)
    const meadow = anchor(world, track.gates[2].s - 31, -11)
    for (let i = 0; i < 112; i++) {
      const x = roll() * 4 - 2,
        z = roll() * 22 - 11,
        h = roll() * 0.6 + 0.6
      p(meadow, 'log', 0x689d35, x, h / 2, z, 0.06, h, 0.06)
      p(meadow, 'bud', [0xff8490, 0xffe653, 0xfffce8][i % 3], x, h, z, 0.54, 0.46, 0.52)
      p(meadow, 'bud', 0xff9c1f, x, h + 0.05, z + 0.18, 0.22)
    }
    pack(meadow)
    return (t: number, tier: number) => {
      wheel.rotation.z = t * 0.53
      foam.visible = tier > 0
      foam.position.y = 0.12 + Math.sin(t * 5) * 0.22
      meadow.rotation.z = Math.sin(t * 2) * 0.05
    }
  }
  function bay() {
    // A single faceted water plane keeps colour and wave detail even at low quality.
    const plane = new T.PlaneGeometry(620, 620, 105, 105)
    plane.rotateX(-Math.PI / 2)
    const points = plane.attributes.position,
      shades = []
    const blue = new T.Color(0x168cbf),
      turquoise = new T.Color(0x4febe3)
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i),
        z = points.getZ(i)
      const wave = Math.cos(x * 0.14 + z * 0.25) * Math.sin(z * 0.2 - x * 0.04)
      points.setY(i, -1.92 + wave * 0.077)
      const tint = blue.clone().lerp(turquoise, 0.39 + wave * 0.19 + roll() * 0.24)
      shades.push(tint.r, tint.g, tint.b)
    }
    plane.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
    kit.resources.add(plane)
    world.add(new T.Mesh(plane, kit.matte))
    const light = anchor(world, track.gates[2].s + 8, -22)
    light.rotation.x = 0
    p(light, 'bud', 0xffd499, 0, -2, 0, 24, 8, 25)
    for (let i = 0; i < 18; i++) {
      const a = i * 0.87
      p(
        light,
        'bud',
        i % 2 ? 0xe39e6b : 0xffeab8,
        Math.cos(a) * 10,
        -1,
        Math.sin(a) * 10,
        5,
        2 + roll() * 6,
        5,
      )
    }
    for (let i = 0; i < 5; i++) {
      const d = 6 - i * 0.58
      p(light, 'tire', i % 2 ? 0xfff4cd : 0xe84d37, 0, 3 + 3 * i, 0, d, 3, d)
      for (const dz of [-1, 1]) p(light, 'box', 0x234766, 0, 3 + i * 3, (dz * d) / 2, 0.78, 1.32, 0.17)
    }
    p(light, 'tire', 0x17496a, 0, 16.7, 0, 6, 0.64, 6)
    p(light, 'tire', 0xffea80, 0, 18, 0, 3.86, 2.15, 3.86)
    for (let i = 0; i < 10; i++)
      p(light, 'log', 0x1b6778, Math.sin(i * 0.628) * 2, 18, Math.cos(i * 0.628) * 2, 0.17, 2.4, 0.17)
    p(light, 'cone', 0xf74628, 0, 20, 0, 5.9, 2.6, 5.9)
    p(light, 'ball', 0xffbe26, 0, 21.5, 0, 1)
    pack(light, true)
    // Waterline islands and bright triangular sails flank both sides of the pier.
    const sea = group(world)
    for (let i = 0; i < 27; i++) {
      const s = i * 25,
        side = i % 2 ? 1 : -1
      const boat = anchor(sea, s, side * (18 + roll() * 21))
      boat.position.y = -1.62
      boat.rotation.x = 0
      boat.rotation.y += roll() * 1.7 - 1
      if (i % 3 === 0) {
        p(boat, 'bud', 0xf4c68e, 0, -1, 0, 17, 9, 15)
        p(boat, 'bud', 0x88ca50, 0, 2.2, 0, 11, 3, 11)
        continue
      }
      p(boat, 'bud', 0x196390, 0, 0.14, 0, 5, 1.68, 2)
      p(boat, 'soft', 0xff6647, 0, 0.58, 0, 4.7, 0.42, 1.82)
      p(boat, 'log', 0x915d34, 0, 3, 0, 0.16, 6, 0.16)
      p(boat, 'cone', 0xfff8e1, -0.79, 3.3, 0, 2.85, 5.16, 0.36).rotation.z = -0.28
      p(boat, 'cone', i % 2 ? 0xf76639 : 0xffc344, 0.97, 2.8, 0, 2.38, 4.3, 0.36).rotation.z = 0.32
    }
    pack(sea, true)
    const kites = [track.gates[0].s - 8, track.gates[1].s + 4, track.gates[2].s - 50].map((s, i) => {
      const kite = anchor(world, s, i === 1 ? -11 : 10, 10)
      const whale = group(kite)
      for (const side of [-1, 1]) {
        p(whale, 'bud', 0x2988d7, 3.24, 0.93, side * 0.65, 1.8, 0.59, 1.2).rotation.y = side * 0.64
        p(whale, 'bud', 0x075db6, 0.2, -0.43, side * 1.36, 1.82, 0.5, 1.1).rotation.y = -side * 0.49
        p(whale, 'ball', 0x192747, -1.24, 0.04, side * 1.08, 0.26)
        p(whale, 'bud', 0xffae87, -0.91, -0.21, side * 1.19, 0.43, 0.22, 0.19)
      }
      p(whale, 'ball', 0x2c9ff0, 0, 0, 0, 5.5, 2.72, 2.52)
      p(whale, 'ball', 0xfff1c3, -0.22, -0.62, 0, 4.64, 1.63, 2.31)
      p(whale, 'bud', 0x2988d7, 2.27, 0.5, 0, 2.2, 0.93, 0.96).rotation.z = 0.35
      p(whale, 'log', 0xfff8de, -0.49, -5.3, 0, 0.037, 8, 0.037)
      pack(whale, true)
      const streamers = group(kite, 3.2, 0.85, 0)
      for (let j = 0; j < 16; j++)
        for (const side of [-1, 1]) {
          const a = j * 0.43
          p(
            streamers,
            'box',
            side === 1 ? 0xff7437 : 0xffcc24,
            j * 0.38,
            0.32 * Math.sin(a) + side * (0.25 + j * 0.03),
            side * 0.24,
            0.46,
            0.205,
            0.105,
          ).rotation.z = Math.cos(a) * 0.34
        }
      pack(streamers, true)
      kite.rotation.y = i === 1 ? Math.PI : 0
      return { kite, streamers, i }
    })
    return (t: number, tier: number) => {
      sea.position.y = Math.sin(t * 1.3) * 0.07
      for (const { kite, streamers, i } of kites) {
        kite.position.y = 9 + 0.7 * Math.sin(t * 1.4 + i)
        kite.rotation.z = 0.07 * Math.sin(t + i)
        streamers.rotation.z = Math.sin(t * 2.2 + i) * 0.16
        streamers.rotation.y = Math.sin(t * 2) * 0.11
      }
    }
  }
  function grove() {
    const bulbs = group(world)
    for (let s = 12; s < track.length; s += 52) {
      const span = anchor(bulbs, s)
      const width = track.width(s) + 0.5
      for (const side of [-1, 1]) p(span, 'log', 0x754465, width * side, 3.7, 0, 0.2, 7.5, 0.2)
      for (let i = -8; i <= 8; i++) {
        const x = i / 8
        p(span, 'box', 0x623f65, x * width, 6.1 + x * x, 0, width / 8 + 0.08, 0.092, 0.1).rotation.z =
          Math.atan2(2 * x, width)
        if (i % 2 === 0)
          p(span, 'bud', i % 4 ? 0xffc43d : 0xfffbaf, x * width, 5.84 + x * x, 0, 0.36, 0.55, 0.36)
      }
    }
    const garland = pack(bulbs, true)
    const warm = garland.material.clone()
    warm.emissive.set(0x37210b)
    garland.material = warm
    kit.resources.add(warm)
    const trees = group(world)
    for (let i = 0; i < track.houses.length; i++) {
      const { s, side } = track.houses[i]
      const root = anchor(trees, s, side * (track.width(s) + 5.9))
      root.rotation.x = 0
      p(root, 'log', 0x6b4057, 0, 4.6, 0, 3.2, 14, 3.2)
      for (let j = 0; j < 5; j++)
        p(
          root,
          'bud',
          j % 2 ? 0x255d7c : 0x466498,
          Math.sin(j * 1.3) * 4,
          12 + roll() * 4,
          Math.cos(j * 1.3) * 3,
          10,
          9,
          10,
        )
      p(root, 'tire', 0xd28858, 0, 4, 0, 8, 0.61, 8)
      p(root, 'log', 0xad5646, 0, 6, 0, 6, 4, 6)
      p(root, 'cone', i % 2 ? 0xf06365 : 0x2baca8, 0, 9.4, 0, 9, 3.68, 9)
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4
        const frame = group(root, 2.92 * Math.sin(a), 6, 2.92 * Math.cos(a))
        frame.rotation.y = a
        p(frame, 'soft', 0xffef85, 0, 0, 0, 1.41, 1.98, 0.22)
        p(frame, 'box', 0x8e4868, 0, 0, 0.11, 0.106, 1.7, 0.09)
        p(frame, 'box', 0x8e4868, 0, 0, 0.11, 1.19, 0.12, 0.09)
      }
      for (const side of [-1, 1]) p(root, 'log', 0xefac6f, side * 0.74, 2, 3.4, 0.18, 4.6, 0.18)
      for (let j = 0; j < 8; j++) p(root, 'box', 0xe39e5b, 0, 0.5 * j, 3.4, 1.6, 0.13, 0.15)
    }
    pack(trees, true)
    const fireflies = group(world)
    for (let i = 0; i < 620; i++) {
      const pt = track.at(roll() * track.length, (roll() - 0.5) * 26)
      p(fireflies, 'bud', i % 2 ? 0xffee72 : 0x70ffee, pt.x, pt.y + roll() * 5 + 0.68, pt.z, 0.11)
    }
    const lights = pack(fireflies, true)
    const shiny = lights.material.clone()
    kit.resources.add(shiny)
    lights.material = shiny
    shiny.emissive.set(0x806816)
    return (t: number, tier: number) => {
      fireflies.visible = tier > 0
      fireflies.position.set(0.64 * Math.sin(t), 0.28 * Math.cos(t * 2), 0.8 * Math.cos(t))
    }
  }
}
