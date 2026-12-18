import {
  drivers,
  migrateRace,
  ranks,
  place,
  validSave,
  type Snapshot,
  type Race,
  type Options,
} from './race.ts'
import { trackIds, type TrackId } from './track.ts'

export const events = {
  practice: { name: '兜风练习', slot: 'practice', race: false, stages: 1 },
  race: { name: '车队竞速', slot: 'progress', race: true, stages: 1 },
  cup: { name: '三站风铃杯', slot: 'cup', race: true, stages: 3 },
  trial: { name: '追影计时', slot: 'trial', race: false, stages: 1 },
  relay: { name: '亲子接力', slot: 'relay', race: false, stages: 2 },
}
export type Mode = keyof typeof events
export const awards: Record<TrackId, string[]> = {
  valley: ['溪谷小车手', '三铃齐响', '乘风出弯'],
  bay: ['海湾小车手', '鲸鱼车贴', '海风围巾'],
  sky: ['云端小车手', '气球车贴', '晴空围巾'],
  grove: ['树屋小车手', '萤火车贴', '星光围巾'],
}
export const symbols = {
  valley: ['花朵车贴', '溪谷围巾'],
  bay: ['鲸鱼车贴', '海风围巾'],
  grove: ['萤火车贴', '星光围巾'],
  sky: ['气球车贴', '晴空围巾'],
}
export type Outfit = { sticker: TrackId | null; scarf: TrackId | null }

export function result(r: Race) {
  const c = r.cars[0]
  return {
    track: r.track,
    laps: c.lap,
    stars: c.stars,
    stunts: c.stunts,
    drafts: c.drafts,
    bells: c.bellCount,
    chains: c.chains,
    best: c.best,
    triple: c.triple,
    gates: c.gateMask,
    marks: c.chainMask,
    ticks: r.ticks,
    places: r.sprint ? ranks(r) : [place(r)],
  }
}
export type Leg = ReturnType<typeof result>
export type Save = Snapshot & { mode: Mode; legs: Leg[]; waiting: boolean }

export function standing(legs: Leg[]) {
  if (!legs.length) return []
  const points = legs[0].places.map((_, i) => legs.reduce((total, leg) => total + leg.places[i], 0))
  return points
    .map((score, id) => ({ id, score, rank: 1 + points.filter((v) => v < score).length }))
    .sort((a, b) => a.rank - b.rank)
}
export function summary(legs: Leg[]) {
  const sum = (key: 'laps' | 'bells' | 'chains' | 'ticks' | 'stars' | 'stunts' | 'drafts') =>
    legs.reduce((v, leg) => v + (leg[key] ?? 0), 0)
  return {
    kart_laps: sum('laps'),
    kart_gates: sum('bells'),
    kart_chains: sum('chains'),
    ticks: sum('ticks'),
    stars: sum('stars'),
    stunts: sum('stunts'),
    drafts: sum('drafts'),
  }
}
export function rewards(leg: Leg) {
  const [finish, triple, wind] = awards[leg.track]
  return [finish, ...(leg.triple ? [triple] : []), ...(leg.chains ? [wind] : [])]
}
export function driverLabel(r: Race, id: number) {
  return drivers[r.cars[id].driver] + (r.cars.length > drivers.length ? ' ' + (id + 1) + '号' : '')
}

export function upgrade(value: unknown) {
  const old = value as Snapshot
  if (![1, 2].includes(old?.race?.version)) return value
  if ('mode' in old) return migrateRace(old)
  if (old.race.version !== 1) return value
  return {
    mode: old.race.race ? 'race' : 'practice',
    legs: [],
    waiting: false,
    ...(migrateRace(old) as Snapshot),
  }
}
export function validEvent(value: unknown, mode: Mode, opts: Options): value is Save {
  const data = value as Save
  if (
    !data ||
    data.mode !== mode ||
    !Array.isArray(data.legs) ||
    data.legs.length >= events[mode].stages ||
    typeof data.waiting !== 'boolean' ||
    !validSave(data, { ...opts, trial: mode === 'trial' })
  )
    return false
  const { race: r, legs, waiting } = data
  if (waiting && (!legs.length || r.ticks !== 0)) return false
  if (mode === 'cup' && r.track !== trackIds[legs.length]) return false
  const validCount = (x: number, max: number) => Number.isInteger(x) && x >= 0 && x <= max
  return legs.every(
    (leg, i) =>
      leg &&
      leg.track === (mode === 'cup' ? trackIds[i] : r.track) &&
      leg.laps === 1 &&
      Number.isSafeInteger(leg.ticks) &&
      leg.ticks > 0 &&
      validCount(leg.stars ?? 0, 12) &&
      validCount(leg.stunts ?? 0, 3) &&
      validCount(leg.drafts ?? 0, leg.ticks) &&
      validCount(leg.bells, 3) &&
      validCount(leg.chains, leg.bells) &&
      leg.best === leg.chains &&
      leg.triple === (leg.bells === 3) &&
      validCount(leg.gates, 7) &&
      validCount(leg.marks, 7) &&
      (leg.gates & leg.marks) === leg.marks &&
      [1, 2, 4].filter((bit) => leg.gates & bit).length === leg.bells &&
      [1, 2, 4].filter((bit) => leg.marks & bit).length === leg.chains &&
      Array.isArray(leg.places) &&
      leg.places.length === r.cars.length &&
      leg.places.every((p) => Number.isInteger(p) && p >= 1 && p <= r.cars.length),
  )
}
