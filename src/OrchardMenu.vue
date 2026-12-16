<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { scene } from './games/fruit/scene'
import { splash } from './sdk/audio'
const props = defineProps<{ active: boolean }>()
const canvas = ref<HTMLCanvasElement>(),
  overlay = ref<HTMLCanvasElement>()
const fruits = [
  [0.135, 0.34, 0, 0.107],
  [0.84, 0.28, 4, 0.077],
  [0.21, 0.76, 5, 0.069],
  [0.887, 0.72, 1, 0.095],
  [0.075, 0.58, 2, 0.046],
  [0.94, 0.49, 3, 0.042],
]
let cleanup = () => {}
onMounted(() => {
  const el = canvas.value!,
    view = scene(el),
    fx = overlay.value!.getContext('2d')!
  let frame = 0,
    last = 0
  const hits = fruits.map(() => -100)
  function animate(ms: number) {
    frame = requestAnimationFrame(animate)
    if (!props.active || ms - last < 32) return
    last = ms
    const t = ms / 1000,
      w = el.clientWidth,
      h = el.clientHeight,
      s = Math.min(w, h)
    if (fx.canvas.width !== w || fx.canvas.height !== h) {
      fx.canvas.width = w
      fx.canvas.height = h
    }
    fx.clearRect(0, 0, w, h)
    const portrait = w < h
    const items = fruits.flatMap(([u, v, type, k], i) => {
      const x = w * u,
        y =
          h * (portrait ? [0.228, 0.193, 0.797, 0.81, 0.47, 0.45][i] : v) +
          s * 0.018 * Math.sin(t * 1.7 + i),
        age = t - hits[i]
      const r = s * k * (portrait ? 0.78 : 1),
        angle = 0.34 * Math.sin(t + i * 3)
      if (age < 1)
        return [-1, 1].map((side) => ({
          x: x + side * r * age,
          y: y + age * age * h,
          r,
          type,
          angle: angle + side * age,
          spin: t,
          side,
        }))
      return [{ x, y, r: r * Math.min(1, (age - 1) * 3), type, angle, spin: t * 0.55, side: 0 }]
    })
    el.onpointerdown = (e) => {
      if (!props.active) return
      for (const o of items)
        if (!o.side && Math.hypot(e.clientX - o.x, e.clientY - o.y) < o.r) {
          hits[fruits.findIndex((f) => f[2] === o.type)] = t
          splash(o.type, 1)
        }
    }
    view.draw(items, w, h, Math.min(devicePixelRatio, 1.5), fx)
  }
  frame = requestAnimationFrame(animate)
  cleanup = () => {
    cancelAnimationFrame(frame)
    view.dispose()
  }
})
onUnmounted(() => cleanup())
</script>
<template>
  <div class="scenery"><i /><b /></div>
  <canvas ref="canvas" /><canvas ref="overlay" style="pointer-events: none" />
</template>
<style scoped>
canvas {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  filter: drop-shadow(0 12px 8px #16593922);
}
.scenery i,
.scenery b {
  animation: drift 12s ease-in-out infinite alternate;
}
@keyframes drift {
  to {
    transform: translateX(-9vw);
  }
}
</style>
