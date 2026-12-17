import { ref } from 'vue'
import type { GameContext } from '../../sdk'
import { SHIP_META } from './Board.vue'
export const sizeName = (n: number) => (n === 1 ? '快局' : n === 2 ? '欢乐局' : '经典局')
export function shipIcon(id?: string) {
  return SHIP_META.find((s) => s.id === id)?.icon || '🚀'
}

export function useSetup(game: GameContext, initialLevel: number) {
  const playType = ref<'solo' | 'local' | 'coop' | 'online'>(game.competition ? 'solo' : 'coop')
  const level = ref<number>(initialLevel === 2 ? 2 : 1)
  const count = ref<number>(2)
  const size = ref(level.value === 1 ? 2 : 4),
    ai = ref(level.value),
    fast = ref(!!game.flag('fast'))
  const onlineCoop = ref(!game.competition)
  function chooseLevel(n: number) {
    level.value = n
    size.value = n === 1 ? 2 : 4
    ai.value = n
  }
  function relay() {
    playType.value = 'coop'
    chooseLevel(1)
    size.value = 1
    count.value = 2
  }
  const myShip = ref<string>('rocket')
  const theme = ref<string>('cosmos')
  const joinCode = ref('')
  const err = ref('')

  return {
    playType,
    level,
    count,
    size,
    ai,
    fast,
    onlineCoop,
    myShip,
    theme,
    joinCode,
    err,
    chooseLevel,
    relay,
  }
}
export type Setup = ReturnType<typeof useSetup>
