<script setup lang="ts">
import { ref } from 'vue'
import { useGame } from '../../sdk'

const game = useGame()
const count = ref(0)
const best = ref(game.storage.read<number>('best') ?? 0)
const target = ref(4)
const done = ref(false)
const limit = game.difficulty === 1 ? 5 : 10
function begin() {
  game.round.start()
  target.value = 4
  count.value = 0
  done.value = false
}
function collect(index: number) {
  if (!game.active || done.value || target.value !== index) return
  game.audio.note(420 + 40 * ++count.value)
  if (count.value > best.value) {
    best.value = count.value
    void game.storage.submitScore(count.value)
  }
  if (count.value === limit) {
    done.value = true
    game.achievements.emit(game.manifest.achievements[0])
    game.round.finish('星空收集', { starlight: count.value })
  } else {
    target.value = (index + 1 + Math.floor(Math.random() * 8)) % 9
  }
}
begin()
</script>
<template>
  <section class="sky">
    <p aria-live="polite">
      {{ done ? '夜空点亮啦！' : '找到金色的星星' }} {{ count }} / {{ limit }} · 最高 {{ best }}
    </p>
    <div v-if="!done" class="stars" :class="{ large: game.flag('large') }">
      <button
        v-for="i in 9"
        :key="i"
        :disabled="i - 1 !== target"
        :aria-label="i - 1 === target ? '点亮星星' : '夜空'"
        @click="collect(i - 1)"
      >
        ★
      </button>
    </div>
    <button v-else class="primary" @click="begin">再玩一次</button>
  </section>
</template>
<style scoped>
.sky {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #fff8da;
  font-weight: 800;
  background: radial-gradient(ellipse at 50% 120%, #4944a0, transparent 82%);
}
.stars {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1vmin;
}
.stars button {
  width: clamp(46px, 18vmin, 114px);
  aspect-ratio: 1;
  border-radius: 32%;
  background: #ffffff0e;
  color: #ffd447;
  font-size: clamp(28px, 9vmin, 52px);
  text-shadow: 0 0 18px #ffcd5e80;
}
.stars.large button {
  font-size: clamp(40px, 14vmin, 80px);
}
.stars button:disabled {
  color: #afaedc60;
  text-shadow: none;
}
</style>
