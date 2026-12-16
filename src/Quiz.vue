<script setup lang="ts">
import { useGame } from './sdk'
import { ref } from 'vue'
import { Circle, Star, Triangle, Square, Heart, Apple } from '@lucide/vue'
import { colors, type PlayProps } from './sdk'
const game = useGame()

const props = defineProps<PlayProps & { count?: boolean }>()
const icons = [Circle, Triangle, Star, Square, Heart],
  options = icons.slice(0, props.level === 1 ? 3 : 5)
const answer = ref(Math.floor(Math.random() * options.length)),
  won = ref(false),
  wrong = ref(-1)
function check(i: number) {
  if (won.value) return
  if (props.count) game.audio.speak(String(i + 1))
  if (answer.value !== i) {
    wrong.value = i
    game.audio.note(220)
    return
  }
  game.audio.note(880, 0.5)
  won.value = true
  wrong.value = -1
  game.clock.delay(() => {
    won.value = false
    answer.value = (i + 1 + Math.floor(Math.random() * (options.length - 1))) % options.length
  }, 1250)
}
</script>
<template>
  <div class="center">
    <div class="question" :class="{ win: won }">
      <Apple v-if="count" v-for="i of answer + 1" fill="#ff5454" color="#9c3824" />
      <component v-else :is="icons[answer]" :fill="colors[answer]" color="white" />
    </div>
    <div class="options">
      <button
        v-for="(icon, i) in options"
        :key="i"
        @click="check(i)"
        :class="{ wrong: i === wrong, win: won && answer === i }"
      >
        <span v-if="count">{{ i + 1 }}</span><component
          v-else
          :is="icon"
          :fill="colors[i]"
          color="white"
        />
      </button>
    </div>
  </div>
</template>
<style scoped>
.question,
.options {
  display: flex;
  gap: 2vw;
  justify-content: center;
}
.question {
  height: 43%;
  align-items: center;
}
.question svg {
  width: min(16vw, 25dvh);
  height: auto;
  stroke-width: 1;
}
.options button {
  background: white;
  border-radius: 24%;
  width: min(17vw, 23dvh);
  aspect-ratio: 1;
  box-shadow: 0 7px #0002;
  font-size: 9vmin;
}
.options svg {
  width: 85%;
  height: auto;
  margin: auto;
}
.win {
  animation: jump 0.45s infinite;
}
.options .win {
  background: #94ec7a;
}
.options .wrong {
  background: #ffdbd2;
  animation: jump 0.3s;
}
</style>
