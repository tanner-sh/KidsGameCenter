<script setup lang="ts">
import { highScore } from '../../platform'
import { ref } from 'vue'
import { colors, note, type PlayProps } from '../../platform'
defineProps<PlayProps>()
const hits = ref<number[]>([])
const count = ref(0)
function pop(i: number) {
  if (hits.value.includes(i)) return
  note(400 + Math.random() * 800)
  hits.value.push(i)
  count.value++
  highScore('bubble', count.value)
  setTimeout(() => (hits.value = hits.value.filter((x) => x !== i)), 600)
}
</script>
<template>
  <div class="bubbles">
    <strong class="points">★ {{ count }}</strong>
    <button
      v-for="i in level === 1 ? 12 : 20"
      :key="i"
      aria-label="泡泡"
      :style="{
        left: ((((i - 1) % (level === 1 ? 4 : 5)) + 0.5) * 100) / (level === 1 ? 4 : 5) + '%',
        top: ((Math.floor((i - 1) / (level === 1 ? 4 : 5)) + 0.55) * 100) / (level === 1 ? 3 : 4) + '%',
        animationDelay: -i * 1.27 + 's',
      }"
      @pointerdown="pop(i)"
    >
      <span
        :style="{
          backgroundColor: colors[(i + (count % 2)) % 7],
          scale: (level === 1 ? 1 : 0.77) * (1 - 0.06 * (i % 4)),
        }"
        :class="{ pop: hits.includes(i) }"
      ></span>
    </button>
  </div>
</template>
<style scoped>
.bubbles {
  position: relative;
  height: 100%;
  background: linear-gradient(#89deff, #e1fbff);
}
button {
  position: absolute;
  translate: -50% -50%;
  animation: bob 3s ease-in-out infinite;
}
span {
  display: block;
  width: min(19vw, 21dvh);
  aspect-ratio: 1;
  border-radius: 50%;
  background:
    radial-gradient(ellipse at 28% 22%, white 4%, transparent 14%),
    radial-gradient(#ffffffaa, transparent 68%);
  box-shadow:
    inset 0 0 14px white,
    inset -6px -12px 12px #66308633,
    0 5px 8px #4889bc30;
  border: 3px solid white;
}
.pop {
  opacity: 0;
  transform: scale(1.34);
  transition: 0.18s;
}
@keyframes bob {
  50% {
    transform: translate(8%, 9%);
  }
}
</style>
