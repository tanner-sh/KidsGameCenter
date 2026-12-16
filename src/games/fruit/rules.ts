import { Kind } from './kinds.ts'

// What a power fruit does, as data: timers are absolute game times, `time` is extra seconds.
export function powerEffect(kind: number, now: number): { double?: number; freeze?: number; rain?: number; time?: number; sound: 'double' | 'freeze' | 'rain' | 'time' | 'bonus' } | undefined {
  if (kind === Kind.Double) return { double: now + 5, sound: 'double' }
  if (kind === Kind.Freeze) return { freeze: now + 5, sound: 'freeze' }
  if (kind === Kind.Rain) return { rain: now + 3, sound: 'rain' }
  if (kind === Kind.Time) return { time: 5, sound: 'time' }
  if (kind === Kind.Bonus) return { sound: 'bonus' }
}
export const MAX_TIME = 90

export type CutStats = { combo: number; cuts: number; score: number; melons: number; total: number; gesture: boolean; otherHand: boolean }
// Achievements earned by one cut, given the totals after it.
export function cutAchievements(s: CutStats): string[] {
  const out: string[] = []
  if (s.gesture && s.combo > 1 && s.otherHand) out.push('双手达人')
  if (s.cuts === 1) {
    out.push('初次丰收')
    if (s.gesture) out.push('隔空高手')
  }
  if (s.score >= 200) out.push('水果高手')
  if (s.combo === 5) out.push('闪电小手')
  if (s.melons === 100) out.push('西瓜达人')
  if (s.total === 1000) out.push('果园之王')
  return out
}
