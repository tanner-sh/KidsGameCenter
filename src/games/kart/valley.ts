import * as T from 'three'
import type { Course } from './track.ts'
import { landmarks } from './landmarks.ts'
import { group, type Workshop } from './models.ts'

function road(kit: Workshop, world: T.Group, track: Course) {
  const { at, length, width, id } = track
  // Tiled shoulders, edging and the road share their cross sections so they never open up in a bend.
  const pos: number[] = [],
    tint: number[] = [],
    indices: number[] = []
  let previous = 0
  for (let m = 0; m <= length; m++) {
    const w = width(m),
      bridge = track.wood(m)
    const grass = id === 'grove' ? 0x39665e : 0x82c95b
    const kerb =
      m % 6 < 3
        ? 0xfff2cd
        : id === 'sky'
          ? 0xff527f
          : id === 'bay'
            ? 0x147e99
            : id === 'grove'
              ? 0x965bb7
              : 0xf77945
    const dirt =
      id === 'sky'
        ? 0x9cb6f2
        : bridge
          ? m % 2
            ? 0xe9a271
            : 0xffbf89
          : id === 'grove'
            ? 0xae87af
            : 0xffcf91
    const bands = [
      [-27, -2, grass],
      [-12, -0.13, grass],
      [-w - 0.7, -0.026, id === 'grove' ? 0x579287 : 0xadd660],
      [-w - 0.09, 0, kerb],
      [-w + 0.46, 0, 0xfff4cc],
      [-w + 0.58, 0, 0xe0a873],
      [-w + 1.4, 0, dirt],
      [-w + 2.2, 0, dirt],
      [0, 0, dirt],
      [w - 2.2, 0, dirt],
      [w - 1.4, 0, 0xe0a873],
      [w - 0.58, 0, 0xfff4cc],
      [w - 0.46, 0, kerb],
      [w + 0.09, 0, id === 'grove' ? 0x579287 : 0xadd660],
      [w + 0.7, -0.026, grass],
      [12, -0.13, grass],
      [27, -2, grass],
    ]
    if (id === 'sky') {
      for (const band of bands) if (band[2] === 0xe0a873) band[2] = 0x7777c9
      bands.splice(-4, 4, [w + 0.09, 0, 0x7466c2], [w + 0.09, -0.65, 0x7466c2])
      bands.splice(0, 3, [-w - 0.09, -0.65, 0x7466c2])
    } else if (id === 'bay') {
      bands.splice(-3, 3, [w + 0.09, -0.5, 0x985936])
      bands.splice(0, 3, [-w - 0.09, -0.5, 0x985936])
    }
    const start = pos.length / 3
    for (let i = 0; i < bands.length - 1; i++) {
      const color = new T.Color(bands[i][2])
      const index = pos.length / 3
      for (const side of [i, i + 1]) {
        const [x, y] = bands[side],
          a = at(m, x)
        pos.push(a.x, a.y + y, a.z)
        const k =
          Math.abs(x) < w - 1 ? 1 - 0.05 * Math.cos(m * 0.6 + x) - (Math.abs(x) > w - 1.5 ? 0.13 : 0) : 1
        tint.push(color.r * k, color.g * k, color.b * k)
      }
      if (m) {
        const j = previous + i * 2
        indices.push(j, j + 1, index, index, j + 1, index + 1)
      }
    }
    previous = start
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  kit.resources.add(geometry)
  world.add(new T.Mesh(geometry, kit.matte))
}

export function scenery(kit: Workshop, world: T.Group, track: Course) {
  const { at, wrap, curvature, width, gates, length, id } = track
  const airport = id === 'sky',
    bay = id === 'bay',
    dusk = id === 'grove'
  function anchor(parent: T.Object3D, s: number, offset = 0, h = 0) {
    const a = at(s, offset),
      g = group(parent, a.x, a.y + h, a.z)
    g.rotation.set(Math.atan(a.slope), a.yaw, 0, 'YXZ')
    return g
  }
  const { part: p, pack } = kit

  let seed = 351
  const roll = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const sky = group(world)
  const hills = group(world)
  for (let i = 0; i < 45; i++) {
    const a = (i / 45) * Math.PI * 2,
      x = Math.cos(a),
      z = Math.sin(a)
    const h = bay ? 10 + roll() * 21 : dusk ? 24 + roll() * 32 : 40 + roll() * 50
    const peak = group(hills, x * 280, airport ? -65 : -9, z * 222)
    p(
      peak,
      'cone',
      airport ? 0xb3c9fa : dusk ? 0x5b589b : bay ? 0x99d6ba : i % 2 ? 0x70aeb8 : 0x679fc5,
      0,
      h * 0.41,
      0,
      99,
      h,
      99,
    )
    if (!bay && !dusk) p(peak, 'cone', 0xe8fcfa, 0, h * 0.8, 0, 28, h * 0.23, 28)
    const cloud = group(sky, x * 202, 25 + roll() * 48, z * 175)
    for (let j = -1; j <= 1; j++)
      p(
        cloud,
        'ball',
        dusk ? 0xfcaed0 : 0xfffdf6,
        j * 8,
        j === 0 ? 4 : 0,
        j * 3,
        19,
        10 + roll() * 8,
        15,
      )
  }
  p(
    hills,
    'box',
    airport ? 0xb5d6fc : bay ? 0x20b8ce : dusk ? 0x215355 : 0x7ec968,
    0,
    airport ? -38 : bay ? -2.6 : -6,
    0,
    600,
    0.1,
    600,
  )
  pack(hills)
  pack(sky)
  road(kit, world, track)
  const animate = landmarks(kit, world, track, anchor, roll)
  const sections: { s: number; land: T.Group; flowers: T.Group }[] = []
  for (let from = 0; from < length; from += 40) {
    const land = group(world),
      flowers = group(world)
    sections.push({ s: from + 20, land, flowers })
    for (let s = from; s < from + 40; s += 2) {
      const w = width(s)
      for (const m of [s, s + 1]) {
        if (track.wood(m)) {
          const seam = anchor(land, m, 0, 0.014)
          p(seam, 'box', 0xc18056, 0, 0, 0, width(m) * 2 - 1.2, 0.012, 0.033)
          for (const side of [-1, 1])
            p(seam, 'box', 0xbe7044, side * (width(m) - 0.97), 0, 0.39, 0.084, 0.013, 0.084)
        }
      }
      for (const side of [-1, 1]) {
        const x = side * (w + 0.17)
        const rail = anchor(land, s, x)
        if (s % 4 === 0) {
          p(
            rail,
            'box',
            airport ? 0x7364b8 : bay ? 0xbf6d43 : dusk ? 0x603866 : 0x915538,
            0,
            0.42,
            0,
            0.25,
            1.02,
            0.28,
          )
          p(rail, 'box', 0xffdeb0, 0, 0.93, 0, 0.287, 0.11, 0.31)
        }
        const next = at(s + 2, side * (width(s + 2) + 0.17)),
          here = at(s, x)
        const len = Math.hypot(next.x - here.x, next.z - here.z)
        const slat = group(rail)
        slat.rotation.y = Math.atan2(here.x - next.x, here.z - next.z) - here.yaw
        p(
          slat,
          'box',
          airport
            ? s % 8 < 4
              ? 0x565bbb
              : 0x7271cd
            : dusk
              ? 0x693872
              : s % 8 < 4
                ? 0xdf8046
                : 0xe79755,
          0,
          0.52,
          -len / 2,
          0.161,
          0.36,
          len + 0.05,
        )
        p(slat, 'box', 0xffcc7a, 0, 0.71, -len / 2, 0.177, 0.065, len + 0.06)
        if (s % 12 === 0 && Math.sign(curvature(s)) === -side) {
          const sign = group(rail, 0, 1.39)
          sign.rotation.y = -side * 0.32
          p(sign, 'box', 0x14695b, 0, 0, 0, 1.46, 0.96, 0.15)
          for (const k of [-1, 1])
            p(sign, 'box', 0xffee91, 0, 0.139 * k, 0.092, 0.67, 0.174, 0.08).rotation.z = k * side * 0.59
        }
        if (airport) {
          if (s % 12 === 4) {
            p(rail, 'log', 0xfef7ea, 0, 1.13, 0, 0.27, 0.41, 0.27)
            p(rail, 'ball', s % 24 ? 0xff4868 : 0xffba18, 0, 1.47, 0, 0.45, 0.52, 0.45)
          }
          if (s % 8 === 0) {
            const cloud = anchor(land, s, side * (w + 7 + roll() * 22), -5.6 - roll() * 6)
            for (let j = -1; j <= 1; j++)
              p(cloud, 'bud', 0xfffaff, j * 4, j === 0 ? 2 : 0, j * 2, 12, 7 + roll() * 3, 14)
          }
          continue
        }
        if (bay) {
          if (s % 4 === 0) {
            p(rail, 'log', 0x985c43, 0, -1.2, 0, 0.38, 2.7, 0.38)
            p(rail, 'log', s % 12 ? 0xfff7df : 0xf15e3c, 0, 1, 0, 0.36, 0.21, 0.36)
          }
          if (s % 16 === 0) {
            const post = group(rail)
            post.rotation.z = -side * 0.06
            p(post, 'log', 0xaf7340, 0, 1.55, 0, 0.082, 1.5, 0.082)
            p(post, 'box', s % 32 ? 0xff6950 : 0xffc53d, 0.32 * side, 2, 0, 0.66, 0.43, 0.045)
            p(post, 'box', 0xfff7d9, 0.32 * side, 2, 0, 0.67, 0.077, 0.052)
          }
          const glint = anchor(flowers, s, side * (w + 2 + roll() * 14))
          glint.position.y = -1.67 + roll() * 0.08
          glint.rotation.set(0, 0, 0)
          p(glint, 'bud', s % 4 ? 0x8dfaff : 0x31deea, 0, 0, 0, 1 + roll() * 6, 0.07, 0.6)
          continue
        }
        const clearing = dusk && track.houses.some((h) => h.side === side && wrap(h.s - s + 10) < 40)
        if (!clearing && s % 8 === 0) {
          const pine = anchor(land, s, side * (w + 4 + roll() * 4), -0.2)
          const scale = 1 + roll() * 1.1
          pine.scale.setScalar(scale)
          p(pine, 'log', 0x915433, 0, 0.92, 0, 0.54, 2, 0.54)
          const crowns = dusk
            ? [0x234671, 0x25637c, 0x458e99]
            : roll() > 0.46
              ? [0x257f52, 0x3caa61, 0x77c454]
              : [0x166f59, 0x2c9367, 0x50b477]
          for (let n = 0; n < 3; n++)
            p(pine, 'cone', crowns[n], 0, 2.03 + n * 1.13, 0, 3.45 - n * 0.53, 2.63, 3.45 - n * 0.53)
          p(pine, 'bud', 0x5da94e, 0, 0.09, 0, 4, 0.12, 4)
          const hill = anchor(land, s, side * (28 + roll() * 15), -5)
          p(
            hill,
            'bud',
            dusk ? 0x36577a : roll() > 0.42 ? 0x7abf65 : 0x61b778,
            0,
            0,
            0,
            28,
            18 + roll() * 17,
            23,
          )
        }
        if (s % 4 === 0) {
          const b = anchor(land, s, side * (w + 2 + roll() * 2), 0.1)
          p(
            b,
            'bud',
            dusk ? 0x357483 : s % 12 === 0 ? 0x60ac43 : 0x91c749,
            0,
            0,
            0,
            2.9,
            1.4 + roll() * 1.6,
            3.2,
          )
        }
        if (dusk) {
          if (s % 6 === 0) {
            const cap = anchor(land, s, side * (w + 1.32 + roll() * 1.5))
            const size = 0.65 + roll()
            cap.scale.setScalar(size)
            p(cap, 'log', 0xffdf91, 0, 0.44, 0, 0.32, 0.88, 0.32)
            p(cap, 'bud', s % 12 ? 0xf67188 : 0x75eed8, 0, 0.91, 0, 1.33, 0.9, 1.33)
            for (const dx of [-0.3, 0, 0.3]) p(cap, 'bud', 0xfff7a2, dx, 1.2, 0.32, 0.18)
          }
          const spark = anchor(flowers, s, side * (w + roll() * 6), 0.45 + roll() * 3)
          p(spark, 'bud', 0xffff85, 0, 0, 0, 0.13)
          continue
        }
        const f = anchor(flowers, s, side * (w + 0.88 + roll()), 0.83 + roll() * 0.25)
        p(f, 'log', 0x408445, 0, -0.31, 0, 0.062, 0.85, 0.062)
        p(f, 'bud', s % 6 ? 0xfff9d1 : 0xff8971, 0, 0, 0, 0.46, 0.38, 0.32)
        p(f, 'bud', 0xffaf1d, 0, 0.02, 0.14, 0.21)
      }
    }
    pack(land)
    pack(flowers, true)
  }
  // Fade overhead geometry between the driver and the chase camera. Keep the road markings visible.
  function overhead(root: T.Group, line: number) {
    const mesh = pack(root, true)
    const material = mesh.material.clone()
    kit.resources.add(material)
    material.transparent = true
    mesh.material = material
    return (s: number) => {
      const passed = wrap(s - line)
      mesh.visible = passed < 4 || passed > 20
      material.opacity = passed > 20 ? 1 : Math.max(0, 1 - passed / 4)
    }
  }
  const finish = anchor(world, 0)
  const checker = group(finish)
  for (let i = -8; i < 8; i++)
    for (let j = 0; j < 2; j++)
      p(checker, 'box', (i + j) % 2 ? 0x30434e : 0xfff9ec, i + 0.5, 0.015, j + 0.5, 1, 0.03, 1)
  pack(checker)
  const posts = group(finish)
  for (const side of [-1, 1]) {
    p(posts, 'log', 0x106e61, side * 7.95, 3.2, 0, 0.45, 6.45, 0.45)
    p(posts, 'ball', 0xffcb43, side * 7.95, 6.67, 0, 0.86)
  }
  p(posts, 'box', 0xffecae, 0, 5.98, 0, 16, 0.16, 0.2)
  for (let i = -8; i <= 8; i++) {
    p(
      posts,
      'cone',
      [0xffb32e, 0xf06844, 0x19b9a1, 0xfff4c8][(i + 8) % 4],
      i * 0.91,
      5.43,
      0,
      0.84,
      1.02,
      0.16,
    ).rotation.z = Math.PI
  }
  const updateFinish = overhead(posts, 0)
  const gateModels = gates.map(({ s, x, half, bands }, i) => {
    const arch = anchor(world, s),
      wood = group(arch)
    for (const side of [-1, 1]) {
      const pole = side * width(s)
      p(wood, 'log', 0x087966, pole, 2.38, 0, 0.63, 4.9, 0.63)
      for (const y of [1.6, 4.4]) p(wood, 'log', 0xffbc43, pole, y, 0, 0.79, 0.33, 0.79)
    }
    const y = (k: number) => 6.1 - 1.48 * k * k
    for (let j = -10; j < 10; j++) {
      const a = j / 10,
        b = (j + 1) / 10
      const beam = group(wood, (a + b) * 0.5 * width(s), (y(a) + y(b)) * 0.5, 0)
      beam.rotation.z = Math.atan2(y(b) - y(a), width(s) * 0.1)
      p(beam, 'box', 0x13856b, 0, 0, 0, width(s) * 0.14, 0.55, 0.63)
      p(beam, 'box', 0xffcd4b, 0, 0.31, 0, width(s) * 0.14, 0.13, 0.65)
    }
    for (const k of [-1, 1])
      p(wood, 'ball', 0xffc538, x + k * 0.4, y(x / width(s)) + 0.41, 0, 0.52, 1.46, 0.42).rotation.z =
        -k * 0.8
    const bell = group(arch, x, y(x / width(s)) - 1, 0)
    p(bell, 'ball', 0xffb421, 0, 0.28, 0, 1.22, 1.15, 1.22)
    p(bell, 'cone', 0xffbd24, 0, 0.43, 0, 1.73, 1.79, 1.73)
    p(bell, 'tire', 0xffdf57, 0, -0.42, 0, 1.75, 0.14, 1.75)
    p(bell, 'ball', 0xad5b16, 0, -0.55, 0, 0.46)
    for (const sign of [-1, 1]) {
      const sash = group(bell, sign * 0.23, -1.02)
      p(sash, 'box', 0x10bca0, 0, 0, 0, 0.164, 1.19, 0.098).rotation.z = sign * 0.4
    }
    const updateBell = overhead(bell, s)
    const updateArch = overhead(wood, s)
    const pad = group(arch)
    for (const { x, half } of bands) {
      p(pad, 'box', 0x00bc9b, x, 0.048, 0, half * 2, 0.046, 5.7)
      for (const z of [-1.8, 0, 1.8])
        for (const side of [-1, 1]) {
          p(pad, 'box', 0xfffee3, x + side * 0.76, 0.086, z, 1.98, 0.028, 0.51).rotation.y = -side * 0.5
        }
      for (const sign of [-1, 1])
        p(pad, 'box', 0x78ffe3, x + sign * (half - 0.13), 0.082, 0, 0.18, 0.024, 5.66)
      for (const ahead of [8, 13, 18]) {
        const arrow = anchor(world, s - ahead, x, 0.047)
        for (const side of [-1, 1]) {
          p(arrow, 'box', 0x087f74, side * 0.58, 0, 0, 1.58, 0.042, 0.53).rotation.y = -side * 0.47
          p(arrow, 'box', 0x65fff0, side * 0.58, 0.027, 0, 1.42, 0.018, 0.31).rotation.y = -side * 0.47
        }
        pack(arrow, true)
      }
    }
    pack(pad, true)
    const ribbon = group(arch, x, 0, 0)
    for (let n = 0; n < 10; n++)
      p(
        ribbon,
        'bud',
        n % 2 ? 0xfbf392 : 0xb9ffec,
        (roll() - 0.5) * half * 1.78,
        roll() * 0.8,
        roll() * 4 - 2,
        0.088,
        0.22,
        0.088,
      )
    pack(ribbon)
    return { ribbon, bell, i, updateArch, updateBell }
  })
  const gifts = track.supplies.map(({ s, xs, split }) => {
    const pickup = anchor(world, s)
    for (const x of xs) {
      const gift = group(pickup, x)
      p(gift, 'soft', 0xf97529, 0, 0, 0, 1.07, 0.98, 1.07)
      p(gift, 'box', 0xffe558, 0, 0.234, 0, 1.14, 0.193, 1.14)
      p(gift, 'box', 0xfff5af, 0, 0, 0, 0.186, 1.02, 1.12)
      for (const side of [-1, 1])
        p(gift, 'ring', 0x15ab96, side * 0.17, 0.616, 0, 0.39, 0.32, 0.4).rotation.z = side * 0.6
    }
    pack(pickup, true)
    return { pickup, s, split }
  })
  return (s: number, time: number, level: number, practice: boolean, calm: boolean, turned: number) => {
    animate(time, level, calm, turned)
    for (const chunk of sections) {
      const gap = wrap(chunk.s - s + 60) - 60
      chunk.land.visible = gap > -36 && gap < 151
      if (dusk || bay)
        chunk.flowers.position.y = calm ? 0 : Math.sin(time * 1.7 + chunk.s) * (bay ? 0.023 : 0.21)
      chunk.flowers.visible = (level > 0 || bay || dusk) && gap > -35 && gap < (level ? 76 : 50)
    }
    updateFinish(s)
    for (const { ribbon, bell, i, updateArch, updateBell } of gateModels) {
      updateArch(s)
      updateBell(s)
      bell.rotation.z = calm ? 0 : 0.14 * Math.sin(3 * time + i)
      ribbon.visible = !calm && level > 0
      ribbon.position.y = 0.31 + 0.26 * Math.sin(time * 4 + i)
    }
    for (const { pickup, s, split } of gifts) {
      pickup.visible = !practice || !split
      pickup.position.y = at(s).y + 1 + (calm ? 0 : 0.119 * Math.sin(time * 3.8))
    }
  }
}
