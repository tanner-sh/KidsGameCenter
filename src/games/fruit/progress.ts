import { ref, type Ref } from 'vue'
import type { GameContext } from '../../sdk'
import { order, menus, complete, type Task } from './missions'

type Snapshot = {
  task: Task
  id: string
  seconds: number
  score: number
  count: number
  peak: number
  maxSwipe: number
  mixed: boolean
  gesture: boolean
}
export function useMissions(
  game: GameContext,
  {
    state,
    mode,
    gesture,
    score,
    count,
    peak,
    maxSwipe,
    mixed,
    special,
    ready,
  }: {
    state: Ref<string>
    mode: Ref<string>
    gesture: Ref<boolean>
    score: Ref<number>
    count: Ref<number>
    peak: Ref<number>
    maxSwipe: Ref<number>
    mixed: Ref<boolean>
    special: boolean
    ready: () => void
  },
) {
  const recipes = () => Math.min(menus.length, game.round.count('recipes') + 1)
  const recipe = ref(game.round.count('recipes') % recipes())
  const task = ref<Task | null>(special ? order(mode.value, game.difficulty, recipe.value) : null)
  const savedRound = ref<{ id: string; seconds: number }>()
  const missionSlot = mode.value + 'run'
  function saveTask() {
    if (!task.value || !game.round.id || state.value === 'done') return
    void game.storage.save(missionSlot, {
      task: task.value,
      id: game.round.id,
      seconds: game.round.seconds,
      score: score.value,
      count: count.value,
      peak: peak.value,
      maxSwipe: maxSwipe.value,
      mixed: mixed.value,
      gesture: gesture.value,
    })
  }
  if (special)
    game.defer(
      game.storage
        .load<Snapshot>(missionSlot)
        .then((saved) => {
          const t = saved?.task
          if (
            !saved ||
            !t ||
            t.mode !== mode.value ||
            !menus[t.recipe] ||
            !Array.isArray(t.done) ||
            !t.done.every((x: unknown) => typeof x === 'boolean') ||
            complete(t)
          )
            return
          if (
            ![saved.count, saved.score, saved.maxSwipe, saved.peak].every(
              (x) => Number.isSafeInteger(x) && x >= 0 && x <= 10000000,
            )
          )
            return
          const expected = order(mode.value, game.difficulty, t.recipe)
          if (expected.targets.length !== t.done.length) return
          task.value = { ...expected, done: t.done }
          recipe.value = t.recipe
          savedRound.value = { id: saved.id, seconds: saved.seconds }
          score.value = saved.score
          count.value = saved.count
          peak.value = saved.peak
          maxSwipe.value = saved.maxSwipe
          mixed.value = saved.mixed || saved.gesture !== gesture.value
          ready()
        })
        .catch(() => {}),
    )

  return { recipe, recipes, task, missionSlot, savedRound, saveTask }
}
