<script setup lang="ts">
import { useGame } from '../../sdk'
import { ref, onMounted } from 'vue'
import { Star } from '@lucide/vue'
import Animal from '../../Animal.vue'
const game = useGame()

const field = ref<HTMLElement>()
onMounted(() =>
  game.input.bind(field.value!, (e) => {
    if (e.type === 'pointerdown') {
      const button = (e.target as Element).closest<HTMLElement>('[data-side]')
      if (button) pick(Number(button.dataset.side))
    }
  }),
)
const score = ref([0, 0])
function pick(i: number) {
  if (score.value[i] === 10) return
  score.value[i]++
  game.audio.note(430 + 130 * i + score.value[i] * 35)
}
</script>
<template>
  <div ref="field" class="duo">
    <div v-for="(n, i) of score" :key="i" class="side">
      <div class="actions"><Animal style="width: 72px" :kind="i ? 'fox' : 'frog'" />{{ n }} / 10</div>
      <button
        v-if="n < 10"
        class="star"
        :style="{
          left: [50, 25, 68, 41, 72, 34, 48, 25, 68, 53][n] + '%',
          top: [53, 33, 67, 75, 44, 52, 34, 68, 63, 55][n] + '%',
        }"
        :data-side="i"
        @click="
          (e) => {
            if (e.detail === 0) pick(i)
          }
        "
        :aria-label="i ? '右边星星' : '左边星星'"
      >
        <Star />
      </button>
      <Animal
        v-else
        style="width: 60%; margin: 12% auto; animation: jump 0.7s infinite"
        :kind="i ? 'fox' : 'frog'"
        wink
      />
    </div>
    <button v-if="score.every((x) => x === 10)" class="again" @click="score = [0, 0]">一起再玩</button>
  </div>
</template>
<style scoped>
.duo {
  display: flex;
  height: 100%;
}
.side {
  position: relative;
  width: 50%;
  font-size: 4vmin;
  background: #c8f3ca;
}
.side + .side {
  background: #ffe1ae;
}
.star {
  position: absolute;
  translate: -50% -50%;
  width: min(21vw, 22dvh);
}
.star svg {
  width: 100%;
  height: auto;
  fill: #ffcd39;
  stroke: white;
  stroke-width: 1.3;
  filter: drop-shadow(0 5px #dc9133);
}
</style>
