import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { trackIds } from './track.ts'
import type { Outfit } from './series.ts'
import type { Driver } from './race.ts'

export const paints = [
  { body: 0xffb72c, trim: 0x079583, coat: 0xe57029, pale: 0xffd28f },
  { body: 0x3995e9, trim: 0x285eab, coat: 0xfff7e5, pale: 0xffc0b0 },
  { body: 0xf05239, trim: 0xbd3624, coat: 0x935133, pale: 0xffce8a },
]
const ink = 0x34213a,
  cream = 0xfff2c3
type Parent = T.Object3D
export function group(parent: Parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}

// Convert collections of painted toy parts into a few draw calls per moving joint or landscape sector.
export function workshop() {
  const parts = {
    box: new T.BoxGeometry(),
    soft: new RoundedBoxGeometry(1, 1, 1, 2, 0.22),
    ball: new T.SphereGeometry(0.5, 16, 12),
    bud: new T.SphereGeometry(0.5, 8, 5),
    tire: new T.CylinderGeometry(0.5, 0.5, 1, 20),
    log: new T.CylinderGeometry(0.5, 0.5, 1, 8),
    cone: new T.CylinderGeometry(0.035, 0.5, 1, 9),
    ring: new T.TorusGeometry(0.4, 0.1, 8, 22),
  }
  const matte = new T.MeshLambertMaterial({ vertexColors: true })
  const enamel = new T.MeshPhongMaterial({ vertexColors: true, shininess: 23, specular: 0x242020 })
  const paintsByColor = new Map<number, T.MeshBasicMaterial>()
  const resources = new Set<T.BufferGeometry | T.Material>([...Object.values(parts), matte, enamel])
  function part(
    parent: Parent,
    type: keyof typeof parts,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
  ) {
    if (!paintsByColor.has(color)) paintsByColor.set(color, new T.MeshBasicMaterial({ color }))
    const mesh = new T.Mesh(parts[type], paintsByColor.get(color)!)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    parent.add(mesh)
    return mesh
  }
  function pack(root: T.Group, shiny = false) {
    const positions: number[] = [],
      normals: number[] = [],
      colors: number[] = [],
      indices: number[] = []
    const v = new T.Vector3(),
      tr = new T.Matrix4(),
      normal = new T.Matrix3()
    root.updateWorldMatrix(true, true)
    const inverse = root.matrixWorld.clone().invert()
    root.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return
      const g = obj.geometry as T.BufferGeometry
      const base = positions.length / 3
      const { r, g: green, b } = obj.material.color
      tr.multiplyMatrices(inverse, obj.matrixWorld)
      normal.getNormalMatrix(tr)
      for (let i = 0; i < g.attributes.position.count; i++) {
        v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(tr)
        positions.push(v.x, v.y, v.z)
        v.fromBufferAttribute(g.attributes.normal, i).applyNormalMatrix(normal)
        normals.push(v.x, v.y, v.z)
        const tint = shiny ? 1 : Math.max(0.62, Math.min(1.16, 0.88 + 0.075 * v.y))
        colors.push(r * tint, green * tint, b * tint)
      }
      if (g.index) for (const i of g.index.array) indices.push(base + i)
      else for (let i = 0; i < g.attributes.position.count; i++) indices.push(base + i)
    })
    root.clear()
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geom.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geom.setIndex(indices)
    resources.add(geom)
    const mesh = new T.Mesh(geom, shiny ? enamel : matte)
    root.add(mesh)
    return mesh
  }
  function dispose() {
    resources.forEach((resource) => resource.dispose())
    paintsByColor.forEach((m) => m.dispose())
  }
  return { part, pack, dispose, resources, matte }
}
export type Workshop = ReturnType<typeof workshop>

function squirrelTail(kit: Workshop, coat: number) {
  const path = new T.CatmullRomCurve3([
    new T.Vector3(0, 0, -0.12),
    new T.Vector3(-0.27, 0, 0.36),
    new T.Vector3(-0.56, 0.37, 0.59),
    new T.Vector3(-0.59, 0.93, 0.55),
    new T.Vector3(-0.38, 1.21, 0.4),
    new T.Vector3(-0.12, 1.25, 0.28),
  ])
  const body = new T.TubeGeometry(path, 32, 1, 16)
  const { position, normal, uv } = body.attributes
  const colors: number[] = []
  const point = new T.Vector3(),
    outward = new T.Vector3(),
    fur = new T.Color(coat),
    cream = new T.Color(0xffcf83)
  for (let i = 0; i < position.count; i++) {
    const t = uv.getX(i)
    const radius = (0.16 + t * 0.29) * Math.sqrt(Math.sin(Math.PI * t))
    point
      .fromBufferAttribute(position, i)
      .addScaledVector(outward.fromBufferAttribute(normal, i), radius - 1)
    position.setXYZ(i, point.x, point.y, point.z)
    const color = t > 0.74 + 0.026 * Math.cos(uv.getY(i) * Math.PI * 6) ? cream : fur
    colors.push(color.r, color.g, color.b)
  }
  body.computeVertexNormals()
  body.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  kit.resources.add(body)
  return new T.Mesh(body, kit.matte)
}

export function toy(kit: Workshop, parent: Parent, kind: Driver, number: number) {
  const { part: p, pack } = kit,
    paint = paints[kind]
  const { body, trim, coat, pale } = paint
  const base = group(parent),
    frame = group(base),
    cab = group(frame)
  const scarf = [0xff6341, 0x17bc99, 0xffc539, 0xba7efa, 0xff8bb1, 0x27d1ce][number]
  p(cab, 'soft', 0x492f28, 0, 0.35, 0, 1.49, 0.28, 2.28)
  p(cab, 'soft', body, 0, 0.56, 0, 1.52, 0.57, 2.28)
  p(cab, 'soft', trim, 0, 0.48, 0, 1.64, 0.15, 2.34)
  p(cab, 'soft', body, 0, 0.75, -0.8, 1.38, 0.34, 0.84)
  p(cab, 'soft', cream, 0, 0.927, -0.86, 0.27, 0.032, 0.58)
  p(cab, 'soft', 0x9d572b, 0, 0.9, 0.25, 1.07, 0.65, 0.49)
  p(cab, 'soft', 0xffe1a1, 0, 0.44, -1.17, 1.27, 0.15, 0.14)
  p(cab, 'soft', 0x77402c, 0, 0.44, 1.16, 1.27, 0.16, 0.14)
  p(cab, 'soft', body, 0, 0.78, 0.9, 1.13, 0.48, 0.5)
  for (const sign of [-1, 1]) {
    p(cab, 'ball', cream, sign * 0.45, 0.73, -1.156, 0.29, 0.27, 0.11)
    p(cab, 'ball', 0xff5242, sign * 0.52, 0.68, 1.12, 0.19, 0.17, 0.07)
    p(cab, 'ball', cream, sign * 0.52, 0.71, 1.155, 0.1, 0.066, 0.032)
    for (const z of [-0.72, 0.72]) {
      p(cab, 'soft', trim, sign * 0.787, 0.738, z, 0.45, 0.16, 0.83)
      p(cab, 'soft', cream, sign * 0.82, 0.825, z, 0.094, 0.023, 0.45)
    }
  }
  // Steering column, wheel and two paws.
  p(cab, 'ring', ink, 0, 1.07, -0.515, 0.68, 0.68, 0.66).rotation.x = -0.48
  p(cab, 'ball', coat, 0, 1.19, 0.01, 0.88, 0.95, 0.71)
  p(cab, 'ball', scarf, 0, 1.46, 0, 0.98, 0.2, 0.85)
  for (const s of [-1, 1]) {
    p(cab, 'ball', coat, s * 0.36, 1.18, -0.19, 0.22, 0.25, 0.62).rotation.x = -0.3
    p(cab, 'ball', pale, s * 0.278, 1.13, -0.49, 0.23, 0.24, 0.2)
  }
  // A raised badge on both bumpers identifies the driver even without colour.
  for (const sign of [-1, 1]) {
    const badge = group(cab, 0, 0.74, sign * 1.168)
    badge.rotation.y = sign === 1 ? 0 : Math.PI
    p(badge, 'ball', trim, 0, 0, 0, 0.446, 0.44, 0.085)
    if (kind === 0) {
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5
        p(badge, 'bud', cream, Math.sin(a) * 0.105, Math.cos(a) * 0.105, 0.042, 0.128, 0.128, 0.05)
      }
      p(badge, 'bud', body, 0, 0, 0.067, 0.134, 0.134, 0.045)
    } else if (kind === 1) {
      p(badge, 'ball', cream, 0, -0.056, 0.052, 0.218, 0.145, 0.04)
      for (let i = -1; i <= 1; i++)
        p(badge, 'bud', cream, i * 0.105, 0.088 - 0.036 * i * i, 0.048, 0.083)
    } else {
      p(badge, 'ball', cream, 0, -0.02, 0.035, 0.214, 0.26, 0.06)
      p(badge, 'soft', 0xffb840, 0, 0.06, 0.062, 0.28, 0.092, 0.06)
    }
  }
  pack(cab, true)
  const wheels = []
  for (const s of [-1, 1])
    for (const z of [-0.72, 0.72]) {
      const wheel = group(base, s * 0.82, 0.36, z)
      p(wheel, 'tire', 0x2b2734, 0, 0, 0, 0.72, 0.39, 0.72).rotation.z = Math.PI / 2
      for (const offset of [-1, 1])
        p(wheel, 'tire', 0x433944, offset * 0.128, 0, 0, 0.731, 0.052, 0.731).rotation.z = Math.PI / 2
      p(wheel, 'tire', 0xffe2a4, s * 0.195, 0, 0, 0.47, 0.05, 0.47).rotation.z = Math.PI / 2
      p(wheel, 'tire', body, s * 0.22, 0, 0, 0.32, 0.045, 0.32).rotation.z = Math.PI / 2
      for (let i = 0; i < 4; i++)
        p(
          wheel,
          'bud',
          0x6d4936,
          s * 0.244,
          0.113 * Math.sin(i * 1.57),
          0.113 * Math.cos(i * 1.57),
          0.052,
        )
      pack(wheel, true)
      wheels.push(wheel)
    }
  const head = group(frame, 0, 1.88, -0.015)
  p(head, 'ball', coat, 0, 0, 0, 1.24, 1.15, 1.08)
  p(head, 'ball', kind === 2 ? pale : coat, 0, -0.044, -0.165, 1.201, 0.98, 0.91)
  for (const s of [-1, 1]) {
    if (kind !== 1) {
      const ear = group(head, s * 0.395, 0.428, 0.038)
      ear.rotation.z = -s * 0.37
      p(ear, 'ball', coat, 0, 0, 0, 0.37, kind === 0 ? 0.58 : 0.37, 0.23)
      p(ear, 'ball', 0xffaa91, 0, 0.004, -0.063, 0.231, kind === 0 ? 0.415 : 0.26, 0.172)
    }
    p(head, 'ball', cream, s * 0.133, -0.198, -0.552, 0.394, 0.284, 0.2)
    p(head, 'ball', ink, s * 0.272, 0.01, -0.572, 0.115, 0.178, 0.067)
    p(head, 'bud', 0xffffff, s * 0.272 - 0.011, 0.052, -0.604, 0.039)
    p(head, 'ball', 0xf4867b, s * 0.414, -0.112, -0.477, 0.147, 0.072, 0.048).rotation.y = -s * 0.64
    p(head, 'ball', cream, s * 0.27, 0.158, -0.525, 0.151, 0.055, 0.065).rotation.z = s * 0.12
  }
  p(head, 'ball', 0x52322d, 0, -0.127, -0.663, 0.153, 0.111, 0.079)
  p(head, 'ball', 0x923c33, 0, -0.283, -0.593, 0.115, 0.103, 0.058)
  if (kind === 2) {
    for (let j = 0; j < 3; j++)
      for (let i = -3; i <= 3; i++) {
        const a = i * 0.48 + j * 0.12
        const quill = group(head, Math.sin(a) * 0.51, Math.cos(a) * 0.53 - j * 0.15, 0.07 + j * 0.2)
        quill.rotation.z = -a
        p(quill, 'cone', j === 1 ? 0x82432b : 0x71391f, 0, 0, 0.06, 0.334, 0.526, 0.38).rotation.x = 0.68
      }
  } else {
    p(head, 'ball', trim, 0, 0.25, 0.052, 1.326, 0.77, 1.151)
    p(head, 'ball', body, 0, 0.241, 0.052, 0.158, 0.816, 1.19)
    p(head, 'soft', trim, 0, 0.242, -0.49, 0.92, 0.086, 0.55)
    for (const s of [-1, 1]) {
      p(head, 'ball', 0x884427, s * 0.589, 0.029, 0, 0.156, 0.459, 0.417)
      p(head, 'ball', 0xffc344, s * 0.645, 0.03, 0, 0.089, 0.307, 0.307)
      p(head, 'ball', 0x754326, s * 0.217, 0.403, -0.448, 0.477, 0.348, 0.164).rotation.x = 0.32
      p(head, 'ball', 0x80e4ee, s * 0.217, 0.415, -0.492, 0.37, 0.244, 0.152).rotation.x = 0.32
      p(head, 'ball', 0xfffdea, s * 0.217 - 0.056, 0.462, -0.558, 0.096, 0.059, 0.032)
    }
  }
  if (number >= 3) {
    for (const side of [-1, 1]) {
      p(head, 'ball', scarf, side * 0.23, 0.27, 0.5, 0.17, 0.47, 0.18)
      p(head, 'bud', cream, side * 0.23, 0.28, 0.59, 0.094)
    }
  }
  pack(head, true)
  const accent = group(frame, 0, kind === 1 ? 2.28 : 1.047, kind === 1 ? 0 : 0.533)
  if (kind === 0) {
    accent.add(squirrelTail(kit, coat))
  } else if (kind === 1) {
    for (const s of [-1, 1]) {
      const ear = group(accent, s * 0.263)
      ear.rotation.z = -s * 0.23
      p(ear, 'ball', coat, 0, 0.371, 0, 0.315, 1.09, 0.256)
      p(ear, 'ball', pale, 0, 0.402, -0.069, 0.161, 0.833, 0.16)
    }
  } else {
    for (let i = 0; i < 2; i++)
      p(accent, 'soft', scarf, i * 0.215 - 0.163, 0.32, 0.31, 0.202, 0.094, 1.06 - i * 0.19).rotation.y =
        i * 0.54 - 0.29
  }
  if (kind !== 0) pack(accent, true)
  const designs = trackIds.map((id, i) => {
    const fabric = group(frame, 0, 1.44, 0)
    const dye = [0xf6603a, 0x196fc3, 0x883fe2, 0xf1447b][i]
    p(fabric, 'ball', dye, 0, 0, 0, 1.11, 0.33, 1.02)
    for (const side of [-1, 1]) {
      const ribbon = group(fabric, side * 0.4, -0.049, 0.3)
      ribbon.rotation.y = side * 0.44
      p(ribbon, 'soft', dye, 0, 0, 0.42, 0.23, 0.13, 1.18)
      for (const z of [0.71, 0.86]) p(ribbon, 'box', 0xffef98, 0, 0, z, 0.24, 0.14, 0.06)
    }
    pack(fabric, true)
    const sticker = group(frame)
    for (const side of [-1, 1]) {
      const badge = group(sticker, 0, 0.72, side * 1.24)
      badge.rotation.y = side === 1 ? 0 : Math.PI
      p(badge, 'ball', 0xfff3bf, 0, 0, 0, 0.65, 0.58, 0.082)
      p(badge, 'ball', dye, 0, 0, 0.034, 0.55, 0.51, 0.074)
      if (i === 3) {
        p(badge, 'ball', 0xffee84, 0, 0.064, 0.098, 0.29, 0.29, 0.067)
        p(badge, 'ball', cream, 0, 0.064, 0.114, 0.116, 0.297, 0.055)
        p(badge, 'box', cream, 0, -0.127, 0.114, 0.1, 0.068, 0.04)
      } else if (i === 1) {
        p(badge, 'ball', cream, -0.04, 0, 0.086, 0.28, 0.18, 0.05)
        p(badge, 'bud', cream, 0.116, 0.048, 0.088, 0.15, 0.094, 0.055).rotation.z = 0.66
        p(badge, 'bud', ink, -0.108, 0.026, 0.117, 0.031)
      } else
        for (let j = 0; j < 5; j++) {
          const spoke = group(badge, 0, 0, 0.09)
          spoke.rotation.z = (j * Math.PI * 2) / 5
          if (i === 0) p(spoke, 'ball', cream, 0, 0.111, 0, 0.114, 0.15, 0.043)
          else p(spoke, 'cone', 0xffec80, 0, 0.081, 0, 0.146, 0.231, 0.07)
        }
      if (!i) p(badge, 'bud', 0xffd33c, 0, 0, 0.12, 0.14, 0.14, 0.056)
    }
    pack(sticker, true)
    return { id, fabric, sticker }
  })
  function dress(outfit?: Outfit) {
    for (const d of designs) {
      d.fabric.visible = outfit?.scarf === d.id
      d.sticker.visible = outfit?.sticker === d.id || (!outfit && number >= 3 && d.id === trackIds[kind])
    }
  }
  return { base, frame, head, wheels, accent, kind, dress }
}
