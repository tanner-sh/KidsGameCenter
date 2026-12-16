<script setup lang="ts">
import { useGame } from '../../sdk'
import { ref } from 'vue'
import Animal from '../../Animal.vue'
import { animals, type PlayProps } from '../../sdk'
const game = useGame()

const props = defineProps<PlayProps>()
const shown = ref<number[]>([]),
  done = ref<number[]>([]),
  deck = ref<string[]>([])
const data = game.storage.read<{ deck: string[]; done: number[] }>()
function reset() {
  void game.storage.save('progress', null)
  const list = animals.slice(0, props.level === 1 ? 3 : 6)
  deck.value = list.concat(list).sort(() => Math.random() - 0.5)
  shown.value = []
  done.value = []
}
if (data) {
  deck.value = data.deck
  done.value = data.done
} else reset()
function flip(i: number) {
  if (shown.value.length === 2 || shown.value.includes(i) || done.value.includes(i)) return
  game.audio.note()
  shown.value.push(i)
  if (shown.value.length === 2) {
    const [a, b] = shown.value
    if (deck.value[a] === deck.value[b]) {
      done.value.push(a, b)
      if (done.value.length === deck.value.length) game.achievements.emit('记忆达人')
      void game.storage.save('progress', { deck: deck.value, done: done.value })
      game.audio.note(880, 0.5)
      shown.value = []
    } else game.clock.delay(() => (shown.value = []), 1100)
  }
}
</script>
<template>
  <div class="center">
    <div class="cards" :style="{ '--cols': level === 1 ? 3 : 4 }">
      <button v-for="(k, i) in deck" :key="i" :class="{ found: done.includes(i) }" @click="flip(i)">
        <Animal v-if="shown.includes(i) || done.includes(i)" :kind="k" /><span v-else>?</span>
      </button>
    </div>
    <button v-if="deck.length === done.length" class="again" @click="reset">好棒！再玩一次</button>
  </div>
</template>
<style scoped>
.cards {
  display: grid;
  width: min(88vw, 100dvh);
  grid-template-columns: repeat(var(--cols), 1fr);
  gap: 2vmin;
}
.cards button {
  border: 6px solid white;
  border-radius: 3vmin;
  aspect-ratio: 1;
  background: #ff877d;
  color: white;
  font-size: 10vmin;
  box-shadow: 0 6px #aa5748;
  display: grid;
  place-items: center;
}
.cards button:has(svg) {
  background: #fff8d9;
}
.cards svg {
  width: 85%;
}
.cards button.found {
  background: #bcf4a9;
  box-shadow: 0 6px #69b576;
}
</style>
