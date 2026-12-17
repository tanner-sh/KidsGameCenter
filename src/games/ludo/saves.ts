import { ref, computed, type Ref } from 'vue'
import type { GameContext } from '../../sdk'
import type { LudoState } from './types'
import * as L from '../../../shared/ludo.mjs'
export function useSaves(game: GameContext, level: Ref<number>, err: Ref<string>) {
  // 存档恢复
  const saves = ref<Record<number, LudoState | null>>({})
  const savedState = computed(() => saves.value[level.value])
  const archived = ref<Record<number, LudoState | null>>({})
  async function loadSaves() {
    const [a, b] = await Promise.all(
      [1, 2].map(async (n) => {
        const store = game.storageForLevel(n)
        const old = await store.load<LudoState>('archive')
        if (old && L.valid(old)) archived.value[n] = old
        return store.load<LudoState>('progress')
      }),
    )
    const active = [a, b].filter((s): s is LudoState => !!s && L.valid(s) && s.phase !== 'done')
    const updates: { level: number; name: string; data: LudoState | null }[] = []
    for (const [i, s] of [a, b].entries()) {
      const n = i + 1
      const proper = s?.level === n && active.includes(s) ? s : active.find((x) => x.level === n) || null
      saves.value[n] = proper
      if (proper !== s && (!s || active.includes(s)))
        updates.push({ level: n, name: 'progress', data: proper })
      const other = active.find((x) => x.level === n && x !== proper)
      if (other && JSON.stringify(other) !== JSON.stringify(proper)) {
        if (archived.value[n] && JSON.stringify(archived.value[n]) !== JSON.stringify(other)) {
          err.value = '发现多个旧进度，已保留原档'
          return
        }
        updates.push({ level: n, name: 'archive', data: other })
        archived.value[n] = other
      }
    }
    await game.storage.migrateSlots(updates)
  }

  function saveTurn(s: LudoState, localSlot: string, face: number) {
    const copy =
      s.phase === 'done'
        ? null
        : {
            ...L.clone(s),
            round: { id: game.round.id, seconds: game.round.seconds },
            face: s.roll || face,
          }
    const local = localSlot === 'archive' ? archived : saves
    local.value[s.level] = copy
    void game.storageForLevel(s.level).save(localSlot, copy)
  }
  return { savedState, archived, loadSaves, saveTurn }
}
