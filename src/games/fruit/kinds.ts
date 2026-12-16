// Named fruit/power kinds. Numeric values index the texture and timbre tables.
export const Kind = {
  Melon: 0,
  Orange: 1,
  Apple: 2,
  Kiwi: 3,
  Pineapple: 4,
  Strawberry: 5,
  Peach: 6,
  Coconut: 7,
  Double: 8,
  Freeze: 9,
  Rain: 10,
  Bonus: 11,
  Time: 12,
  Grape: 13,
  Lemon: 14,
  Cloud: 15,
} as const
export type FruitKind = (typeof Kind)[keyof typeof Kind]
export const plainFruits: number[] = [
  Kind.Melon,
  Kind.Orange,
  Kind.Apple,
  Kind.Kiwi,
  Kind.Pineapple,
  Kind.Strawberry,
  Kind.Peach,
  Kind.Coconut,
  Kind.Grape,
  Kind.Lemon,
]
export const isPower = (t: number) => t >= Kind.Double && t <= Kind.Time
export const isCloud = (t: number) => t === Kind.Cloud
export const isFruit = (t: number) => !isPower(t) && !isCloud(t)

// Combo -> points. Highest matching threshold wins.
export const comboTable: [number, number][] = [
  [10, 300],
  [8, 200],
  [5, 100],
  [3, 45],
  [2, 25],
  [0, 10],
]
export function comboPoints(combo: number, type: number, doubled = false) {
  const base = type === Kind.Bonus ? 50 : comboTable.find(([n]) => combo >= n)![1]
  return base * (doubled ? 2 : 1)
}
// Extra points for slicing several fruits in one swipe.
export const multiBonus = (n: number) => (n >= 3 ? 20 * (n - 2) : 0)

export type Wave = { name: string; gap: number; extra: number; power: number; cloud: number }
const cycle: { until: number; wave: Wave }[] = [
  { until: 15, wave: { name: '热身', gap: 1.1, extra: 0, power: 1, cloud: 0.5 } },
  { until: 30, wave: { name: '水果潮', gap: 0.8, extra: 1, power: 1, cloud: 1 } },
  { until: 45, wave: { name: '金果时刻', gap: 1, extra: 0, power: 3, cloud: 0.3 } },
  { until: 60, wave: { name: '冲刺', gap: 0.6, extra: 1, power: 1.3, cloud: 1.3 } },
]
// Waves repeat every 60 seconds of play. `elapsed` is play time in seconds.
export function waveAt(elapsed: number): Wave {
  const t = elapsed % 60
  return (cycle.find((c) => t < c.until) ?? cycle[3]).wave
}
