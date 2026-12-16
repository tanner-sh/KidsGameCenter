<script setup lang="ts">
import { useGame } from '../../sdk'
import { ref } from 'vue'
import { type PlayProps } from '../../sdk'
import Animal from '../../Animal.vue'
const game = useGame()

const p = defineProps<PlayProps>(),
  active = ref(2),
  hits = ref(0)
game.clock.every(
  () => {
    if (!p.paused) active.value = 1 + Math.floor(Math.random() * (p.level === 1 ? 6 : 9))
  },
  p.level === 1 ? 1850 : 950,
)

function hit(i: number) {
  if (i === active.value) {
    game.audio.note(670, 0.3)
    hits.value++
    void game.storage.submitScore(hits.value)
    active.value = 0
  }
}
</script>
<template>
  <div class="center">
    <strong class="points">★ {{ hits }}</strong>
    <div class="field">
      <button v-for="i in level === 1 ? 6 : 9" :key="i" @pointerdown="hit(i)" aria-label="地洞">
        <Animal v-if="active === i" kind="mole" />
      </button>
    </div>
  </div>
</template>
<style scoped>
.field {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  width: min(95vw, 115dvh);
  height: 90%;
  gap: 2vh 4vw;
}
.field button {
  position: relative;
}
.field button:before {
  content: '';
  position: absolute;
  inset: 61% 0 3%;
  background: #703b27;
  border-radius: 60%;
  border: 1vmin solid #ca8b45;
}
.field svg {
  height: 90%;
  width: 100%;
  position: absolute;
  inset: 0;
  animation: jump 0.3s;
}
</style>
