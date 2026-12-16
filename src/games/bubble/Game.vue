<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { colors } from '../../sdk'
import { useGame } from '../../sdk'
import { scene, texture } from '../../engines/pixi'
const game = useGame()
const field = ref<HTMLElement>(),
  count = ref(0)
const easy = game.difficulty === 1,
  cols = easy ? 4 : 5,
  rows = easy ? 3 : 4
const hits = new Map<number, number>()
let time = 0
function pop(i: number) {
  if (hits.has(i) || !game.active) return
  game.audio.note(400 + Math.random() * 800)
  hits.set(i, time)
  count.value++
  void game.storage.submitScore(count.value)
  game.clock.delay(() => hits.delete(i), 600)
}
async function init() {
  const el = field.value!
  const view = await scene(game, el)
  const bubbles = colors.map((color) =>
    texture(256, (c) => {
      c.beginPath()
      c.arc(128, 128, 121, 0, 2 * Math.PI)
      c.fillStyle = color
      c.fill()
      const gradient = c.createRadialGradient(101, 83, 4, 128, 128, 122)
      gradient.addColorStop(0, '#ffffffbf')
      gradient.addColorStop(0.72, '#ffffff22')
      gradient.addColorStop(1, '#43256b44')
      c.fillStyle = gradient
      c.fill()
      c.lineWidth = 6
      c.strokeStyle = 'white'
      c.stroke()
      c.beginPath()
      c.ellipse(79, 62, 24, 12, -0.6, 0, Math.PI * 2)
      c.fillStyle = 'white'
      c.fill()
      c.beginPath()
      c.arc(53, 92, 6, 0, Math.PI * 2)
      c.fill()
    }),
  )
  const buttons = el.querySelectorAll('button')
  game.loop.frame((dt) => {
    time += dt
    const w = el.clientWidth,
      h = el.clientHeight
    if (!w || !h) return
    view.begin(w, h)
    const d = Math.min(w / cols, h / rows) * 0.91
    buttons.forEach((button, i) => {
      const bob = Math.sin(((time + i * 1.27) * 2 * Math.PI) / 3) * d * 0.045
      const x = (((i % cols) + 0.5) * w) / cols + bob,
        y = ((Math.floor(i / cols) + 0.5) * h) / rows + bob
      const t = hits.has(i) ? Math.min(1, (time - hits.get(i)!) / 0.18) : 0
      if (t < 1)
        view.sprite(
          bubbles[(i + 1 + (count.value % 2)) % colors.length],
          x,
          y,
          d * (1 - 0.06 * (i % 4)) * (1 + t * 0.34),
          0,
          1 - t,
        )
    })
    view.end()
  })
}
onMounted(() => game.defer(init()))
</script>
<template>
  <div class="bubbles" ref="field" :style="{ gridTemplateColumns: 'repeat(' + cols + ',1fr)' }">
    <strong class="points">★ {{ count }}</strong>
    <button
      v-for="i in rows * cols"
      :key="i"
      aria-label="泡泡"
      @pointerdown="pop(i - 1)"
      @click="
        (e) => {
          if (e.detail === 0) pop(i - 1)
        }
      "
    ></button>
  </div>
</template>
<style scoped>
.bubbles {
  position: relative;
  height: 100%;
  display: grid;
  background: linear-gradient(#89deff, #e1fbff);
}
button {
  position: relative;
}
</style>
