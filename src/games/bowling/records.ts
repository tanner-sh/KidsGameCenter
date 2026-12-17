import { computed, ref, type Ref } from 'vue'
import type { GameContext } from '../../sdk'
import { modes, type Mode } from './challenges'
import * as B from '../../../shared/bowling.mjs'
export type BowlingState = ReturnType<typeof B.createGame>
export type Attempt = { hit: boolean; pins: number; title: string; tip: string }
type Meta = { id?: string; seconds?: number }
export type Resume = {
  mode: Mode
  state: BowlingState
  seat: number
  party: BowlingState[]
  attempts: Attempt[]
  round: Meta
  mint: boolean
}

export function useRecords(game: GameContext, level: Ref<number>, selection: Ref<Mode>) {
  const resume = ref<Record<string, Resume>>({})
  const meta = ref<Record<number, Meta>>({})
  const stores = [game.storageForLevel(1), game.storageForLevel(2)]
  const store = computed(() => stores[level.value - 1])
  const saves = ref<(BowlingState | null)[]>([null, null])
  const savedState = computed(() => saves.value[level.value - 1])
  const bestScores = ref(stores.map((s) => s.read<number>('best') || 0))
  const extraBest = ref<Record<string, number>>({})
  const bestScore = computed(() =>
    selection.value === 'classic'
      ? bestScores.value[level.value - 1]
      : (extraBest.value[selection.value + level.value] ??
        (store.value.read<number>(selection.value + 'best') || 0)),
  )
  function recordExtra(value: number) {
    isNewRecord.value = value > bestScore.value
    if (!isNewRecord.value) return
    extraBest.value[selection.value + level.value] = value
    void store.value.save(selection.value + 'best', value)
  }
  const extraKey = computed(() => (selection.value === 'family' ? 'family' : selection.value + 'run'))
  const previous = computed(() => resume.value[extraKey.value + level.value])
  const isNewRecord = ref(false)

  async function loadSaved() {
    const raw = await Promise.all(stores.map((s) => s.load<unknown>('progress')))
    for (const [i, s] of stores.entries()) {
      const data = raw[i] as { round?: Meta } | null
      if (data?.round) meta.value[i + 1] = data.round
      for (const slot of ['trainingrun', 'targetrun', 'patternrun', 'sparerun', 'family']) {
        const save = await s.load<Resume>(slot)
        if (
          !save ||
          !Object.hasOwn(modes, save.mode) ||
          save.state?.level !== i + 1 ||
          !Array.isArray(save.attempts) ||
          save.attempts.length >= 3 ||
          !Array.isArray(save.party)
        )
          continue
        const current = B.deserialize(JSON.stringify(save.state))
        const players = save.party.map((p) => B.deserialize(JSON.stringify(p)))
        if (!current || current.done || players.some((p) => !p || p.level !== i + 1)) continue
        if (
          slot === 'family'
            ? save.mode !== 'family' || players.length < 2 || players.length > 4 || !players[save.seat]
            : save.mode + 'run' !== slot
        )
          continue
        resume.value[slot + (i + 1)] = { ...save, state: current, party: players as BowlingState[] }
      }
    }
    const parsed = raw.map((data) =>
      B.deserialize(typeof data === 'string' ? data : JSON.stringify(data)),
    )
    for (const [i, saved] of parsed.entries()) {
      if (!saved || saved.done || !saved.rolls.length) continue
      const target = saved.level - 1
      // 旧版可能将进度写到默认难度。优先保留正确槽位的记录。
      if (target !== i && parsed[target]?.level === saved.level) continue
      saves.value[target] = saved
    }
    // 写入并确认成功后再清除错位副本，避免存储失败时丢失进度。
    for (const [i, saved] of saves.value.entries()) {
      if (!saved || parsed[i]?.level === saved.level) continue
      await stores[i].save('progress', saved)
      const copy = await stores[i].load('progress')
      if (!saves.value[1 - i] && JSON.stringify(copy) === JSON.stringify(saved)) {
        await stores[1 - i].save('progress', null)
      }
    }
  }

  function saveSnapshot(data: Resume | null) {
    const key = extraKey.value + level.value
    if (data) resume.value[key] = JSON.parse(JSON.stringify(data))
    else delete resume.value[key]
    void store.value.save(extraKey.value, resume.value[key] ?? null)
  }
  function saveClassic(state: BowlingState, finalScore: number) {
    // 自动存档与高分同步
    if (state.done) {
      void store.value.save('progress', null)
      const prevBest = store.value.read<number>('best') || 0
      isNewRecord.value = finalScore > prevBest
      if (finalScore > prevBest) {
        bestScores.value[level.value - 1] = finalScore
        void store.value.submitScore(finalScore)
      }
      const prevStrikes = store.value.read<number>('strikesbest') || 0
      if (state.strikes > prevStrikes) {
        void store.value.save('strikesbest', state.strikes)
      }
      if ((state.level === 1 && finalScore >= 45) || (state.level === 2 && finalScore >= 100)) {
        game.achievements.emit('银河高手')
      }
      saves.value[level.value - 1] = null
    } else {
      meta.value[level.value] = { id: game.round.id, seconds: game.round.seconds }
      void store.value.save('progress', { ...state, round: meta.value[level.value] })
      saves.value[level.value - 1] = state
    }
  }
  return {
    savedState,
    previous,
    bestScore,
    isNewRecord,
    meta,
    loadSaved,
    recordExtra,
    saveSnapshot,
    saveClassic,
  }
}
