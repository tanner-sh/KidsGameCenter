export const trackIds = ['valley', 'bay', 'grove', 'sky'] as const
export type TrackId = (typeof trackIds)[number]
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi))
type Route = {
  name: string
  length: number
  lines: [number, number, number, number]
  places: [string, string, string]
  start: [number, number]
  bends: number[][]
  bridges: [number, number][]
  preview: number
  center: [number, number]
  turn: number
  ramps: number[]
  // Each entry starts a line of three stars, with one lateral offset per star.
  rows: [number, number, number, number][]
}
const routes: Record<TrackId, Route> = {
  valley: {
    name: '松果溪谷',
    ramps: [49, 484],
    rows: [
      [23, 0, 0, 0],
      [142, -1, -2, -3],
      [310, 1, 2, 3],
      [651, 0, 0, 0],
    ],
    length: 720,
    lines: [220, 280, 400, 600],
    places: ['水车', '松林', '花田'],
    start: [615, 390],
    center: [530, 245],
    bridges: [
      [47, 71],
      [263, 287],
    ],
    preview: 247,
    turn: -1,
    bends: [
      [680, 390, 755, 390, 820, 390],
      [1037, 390, 1037, 104, 820, 104],
      [641, 104, 670, 234, 530, 234],
      [398, 234, 380, 100, 238, 100],
      [42, 100, 28, 390, 237, 390],
      [363, 390, 489, 390, 615, 390],
    ],
  },
  bay: {
    name: '风筝海湾',
    ramps: [62, 466],
    rows: [
      [24, 0, 0, 0],
      [107, 1, 2, 3],
      [287, -3, -2, -1],
      [625, 0, 0, 0],
    ],
    length: 680,
    lines: [170, 240, 380, 570],
    places: ['白帆', '栈桥', '灯塔'],
    start: [42, -64],
    center: [0, 0],
    bridges: [[0, 681]],
    preview: 402,
    turn: 1,
    bends: [
      [54, -64, 77, -64, 90, -64],
      [161, -64, 164, 54, 103, 67],
      [51, 78, 22, 22, -22, 44],
      [-54, 60, -54, 88, -104, 71],
      [-168, 49, -157, -64, -77, -64],
      [-39, -64, 3, -64, 42, -64],
    ],
  },
  grove: {
    name: '萤火树屋',
    ramps: [65, 445],
    rows: [
      [24, 0, 0, 0],
      [202, 3, 2, 1],
      [513, -1, -2, -3],
      [595, 0, 0, 0],
    ],
    length: 760,
    lines: [156, 250, 365, 700],
    places: ['蘑菇', '树洞', '萤火'],
    start: [24, 72],
    center: [0, 0],
    bridges: [
      [34, 58],
      [246, 282],
      [528, 561],
    ],
    preview: 325,
    turn: -1,
    bends: [
      [50, 72, 97, 85, 116, 54],
      [149, 0, 85, 12, 73, -39],
      [61, -90, -9, -115, -50, -65],
      [-85, -22, -133, -78, -148, -30],
      [-166, 28, -91, -5, -76, 38],
      [-61, 81, -5, 72, 24, 72],
    ],
  },
  sky: {
    name: '云朵空港',
    length: 800,
    lines: [185, 262, 466, 703],
    places: ['云帆', '风塔', '飞船'],
    start: [16, 94],
    center: [0, 0],
    bridges: [],
    preview: 212,
    turn: -1,
    ramps: [74, 315, 536],
    rows: [
      [31, 0, 0, 0],
      [226, 1, 2, 3],
      [395, -1, -2, -3],
      [619, 0, 0, 0],
    ],
    bends: [
      [54, 94, 91, 94, 117, 71],
      [162, 31, 155, -40, 102, -69],
      [56, -94, 43, -29, -12, -50],
      [-57, -67, -99, -126, -142, -66],
      [-169, -26, -121, -7, -128, 35],
      [-140, 113, -37, 94, 16, 94],
    ],
  },
}

// Sample one arc-length metre at a time. X/Z is the map plane, +offset is driver's right.
function buildPath(id: TrackId, wrap: (s: number) => number) {
  const { length, start, center, bends } = routes[id]
  const samples = [{ x: start[0], z: start[1], s: 0 }]
  for (const [x1, z1, x2, z2, x3, z3] of bends) {
    const p = samples.at(-1)!
    for (let i = 1; i <= 600; i++) {
      const t = i / 600,
        u = 1 - t
      const x = p.x * u ** 3 + 3 * x1 * u * u * t + 3 * x2 * u * t * t + x3 * t ** 3
      const z = p.z * u ** 3 + 3 * z1 * u * u * t + 3 * z2 * u * t * t + z3 * t ** 3
      const a = samples.at(-1)!
      samples.push({ x, z, s: a.s + Math.hypot(x - a.x, z - a.z) })
    }
  }
  const k = length / samples.at(-1)!.s,
    points: { x: number; y: number; z: number; dx: number; dz: number; curve: number }[] = []
  let i = 1
  // One uniformly spaced sample per metre, with a gentle climb in the pine woods.
  for (let m = 0; m < length; m++) {
    while (samples[i].s * k < m) i++
    const a = samples[i - 1],
      b = samples[i],
      f = (m / k - a.s) / (b.s - a.s)
    const y =
      id === 'sky'
        ? 4.2 * Math.sin((m * Math.PI * 4) / length) + 1.45 * Math.sin((m * Math.PI * 8) / length)
        : id !== 'valley'
          ? (id === 'bay' ? 0.6 : 2.4) * Math.sin((m * Math.PI * 4) / length)
          : 1.2 * Math.sin((2 * Math.PI * m) / length) +
            3.4 * (1 + Math.cos(Math.PI * clamp((m - 442) / 144, -1, 1)))
    points.push({
      x: k * (a.x + f * (b.x - a.x) - center[0]),
      z: k * (a.z + f * (b.z - a.z) - center[1]),
      y,
      dx: 0,
      dz: 0,
      curve: 0,
    })
  }
  points.forEach((p, i) => {
    const a = points[wrap(i - 1)],
      b = points[wrap(i + 1)],
      d = Math.hypot(b.x - a.x, b.z - a.z)
    p.dx = (b.x - a.x) / d
    p.dz = (b.z - a.z) / d
  })
  points.forEach((p, i) => {
    const a = points[wrap(i - 2)],
      b = points[wrap(i + 2)]
    p.curve = (a.dx * b.dz - a.dz * b.dx) / 4
  })
  return points
}

function createCourse(id: TrackId, legacy = false) {
  const { name, length, lines, places, bridges, preview, turn } = routes[id]
  const checks = [...lines, length]
  const [a, bridge, b, c] = lines
  const wrap = (s: number) => ((s % length) + length) % length
  const path = buildPath(id, wrap)
  const curvature = (s: number) => path[wrap(Math.round(s))].curve
  function at(s: number, lateral = 0) {
    const d = wrap(s),
      i = Math.floor(d),
      f = d - i,
      a = path[i],
      b = path[(i + 1) % length]
    const dx = a.dx + (b.dx - a.dx) * f,
      dz = a.dz + (b.dz - a.dz) * f
    return {
      x: a.x + (b.x - a.x) * f - dz * lateral,
      z: a.z + (b.z - a.z) * f + dx * lateral,
      y: a.y + (b.y - a.y) * f,
      dx,
      dz,
      yaw: Math.atan2(-dx, -dz),
      slope: b.y - a.y,
    }
  }

  const gates = [
    { s: a, x: 0, half: 4.9 },
    { s: b, x: legacy ? -3 : id === 'bay' ? -3.9 : -3.5, half: 3 },
    { s: c, x: 0, half: 3.7 },
  ].map((gate, i) => ({
    ...gate,
    name: places[i],
    bands:
      id === 'bay' && i === 2
        ? [
            { x: -3.2, half: 2.9 },
            { x: 3.2, half: 2.9 },
          ]
        : [{ x: gate.x, half: gate.half }],
  }))
  const supplies = [
    { s: bridge, xs: [-4, -2, 0, 2, 4], split: false },
    { s: b, xs: [2, 5], split: true },
  ]
  function width(s: number) {
    const d = wrap(s)
    return (
      6 +
      2 *
        Math.max(
          0,
          1 - Math.min(d, length - d, Math.abs(d - b), id === 'bay' ? Math.abs(d - c) : Infinity) / 42,
        )
    )
  }
  const wood = (s: number) =>
    id === 'bay' || bridges.some(([from, to]) => wrap(s) > from && wrap(s) < to)
  const lesson = { aim: a - 40, select: b - 42, drift: c - 40 }
  const ramps = routes[id].ramps
  const stars = routes[id].rows.flatMap(([s, ...xs]) => xs.map((x, i) => ({ s: s + 6 * i, x })))
  const houses =
    id === 'grove'
      ? Array.from({ length: 12 }, (_, i) => {
          const s = 38 + 62 * i
          return { s, side: -Math.sign(curvature(s) || 1) }
        })
      : []
  return {
    id,
    name,
    length,
    checks,
    stars,
    ramps,
    houses,
    gates,
    supplies,
    width,
    wrap,
    at,
    curvature,
    wood,
    preview,
    turn,
    lesson,
  }
}
export type Course = ReturnType<typeof createCourse>
export const courses = {
  valley: createCourse('valley'),
  bay: createCourse('bay'),
  grove: createCourse('grove'),
  sky: createCourse('sky'),
}
const original = createCourse('valley', true)
export const courseFor = (race: { track: TrackId; version: number }) =>
  race.version === 1 ? original : courses[race.track]
// Creek geometry is also used by the original replays.
export const { length, checks, gates, width, at, wrap, curvature } = courses.valley
