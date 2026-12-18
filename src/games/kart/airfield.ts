import type * as T from 'three'
import type { Anchor } from './landmarks'
import { group, type Workshop } from './models'
import type { Course } from './track'

const cream = 0xfff4cf,
  pink = 0xff4268,
  teal = 0x06b4b9,
  yellow = 0xffb325,
  violet = 0x7955dd
export function airfield(kit: Workshop, world: T.Group, track: Course, anchor: Anchor) {
  const { part: p, pack } = kit
  const balloons = Array.from({ length: 16 }, (_, i) => {
    const root = anchor(
      world,
      38 + i * 49,
      (i % 2 ? -1 : 1) * (16 + 7 * (i % 3)),
      i % 3 === 2 ? 9 : -4 + (i % 4) * 2,
    )
    root.rotation.x = 0
    const tint = [pink, teal, yellow, violet][i % 4]
    for (let j = 0; j < 12; j++) {
      const sail = group(root)
      sail.rotation.y = (j * Math.PI) / 6
      p(sail, 'ball', j % 2 ? tint : cream, 0, 7.8, 2.67, 2.27, 8.7, 3.82).rotation.x = 0.3
    }
    p(root, 'ball', tint, 0, 8.5, 0, 7.05, 8.1, 7.05)
    p(root, 'cone', tint, 0, 4.06, 0, 6.15, 4.95, 6.15).rotation.x = Math.PI
    p(root, 'tire', yellow, 0, 2.5, 0, 1.68, 0.52, 1.68)
    for (const side of [-1, 1])
      for (const z of [-1, 1]) p(root, 'log', 0x784337, 0.65 * side, 1.47, 0.65 * z, 0.086, 2.15, 0.086)
    p(root, 'soft', 0xcd653a, 0, 0, 0, 1.84, 1.42, 1.84)
    p(root, 'box', yellow, 0, 0.56, 0, 1.92, 0.27, 1.92)
    pack(root, true)
    root.scale.setScalar([1, 0.77, 1.26, 0.91][i % 4])
    return { root, base: root.position.y }
  })
  const rotors = [115, 286, 410, 501, 599, 760].map((s, i) => {
    const island = anchor(world, s, (i % 2 ? 1 : -1) * 18, -4)
    island.rotation.x = 0
    p(island, 'cone', 0xa285cb, 0, -4, 0, 16, 12, 16).rotation.x = Math.PI
    p(island, 'bud', 0x90d7c2, 0, 1.75, 0, 17, 3.4, 16)
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4
      p(island, 'bud', 0xfffaff, Math.cos(a) * 7, -0.5, Math.sin(a) * 6, 6, 4.8, 6)
    }
    for (let n = 0; n < 6; n++)
      p(island, 'tire', n % 2 ? pink : cream, 0, 4 + n * 1.5, 0, 3.8 - n * 0.28, 1.52, 3.8 - n * 0.28)
    p(island, 'tire', violet, 0, 11.9, 0, 4.18, 0.49, 4.18)
    p(island, 'tire', teal, 0, 12.8, 0, 3.66, 1.33, 3.66)
    p(island, 'cone', pink, 0, 14.52, 0, 4.51, 2.3, 4.51)
    p(island, 'ball', yellow, 0, 15.64, 0, 0.87)
    pack(island, true)
    const blades = group(island, 0, 10.68, 2.46)
    for (let j = 0; j < 3; j++) {
      const blade = group(blades)
      blade.rotation.z = (2 * Math.PI * j) / 3
      p(blade, 'soft', cream, 0, 2.6, 0, 1.02, 5.26, 0.28)
      p(blade, 'box', yellow, 0, 4.46, 0, 1.03, 0.59, 0.29)
    }
    p(blades, 'ball', violet, 0, 0, 0, 1.79)
    pack(blades, true)
    return blades
  })
  const blimp = anchor(world, track.gates[2].s + 9, 19, 9)
  blimp.rotation.set(0, blimp.rotation.y + 0.52, 0)
  p(blimp, 'ball', cream, 0, 0, 0, 22, 8.6, 8.6)
  p(blimp, 'ball', teal, 0, 0, 0, 22.4, 3.2, 8.78)
  p(blimp, 'soft', violet, 0, -4.1, 0, 8.7, 2.3, 3.9)
  for (let i = -2; i <= 2; i++) p(blimp, 'soft', 0x95f8ff, i * 1.45, -4.1, 1.97, 1.15, 1, 0.23)
  for (const side of [-1, 1]) {
    p(blimp, 'soft', pink, 8.6, side * 2.98, 0, 3.55, 4.64, 0.68).rotation.z = -side * 0.5
    p(blimp, 'soft', yellow, 7, 0, side * 3.85, 4, 0.67, 5)
  }
  pack(blimp, true)
  const h = blimp.position.y
  return (t: number) => {
    balloons.forEach(({ root, base }, i) => {
      root.position.y = base + Math.sin(0.75 * t + i) * 1.35
    })
    for (const blade of rotors) blade.rotation.z = t * 1.62
    blimp.position.y = h + Math.sin(t * 0.64) * 1.45
  }
}
