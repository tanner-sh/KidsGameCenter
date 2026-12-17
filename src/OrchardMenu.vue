<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { splash } from './sdk/audio'
const props = defineProps<{ active: boolean }>()
const canvas = ref<HTMLCanvasElement>()
// Lobby artwork stays independent of the game renderers and WebGL.
const palette = ['#38b96e', '#ff8546', '#ffd54b', '#e45061', '#9c72d9', '#7acf45']
function draw(
  ctx: CanvasRenderingContext2D,
  item: { x: number; y: number; r: number; type: number; angle: number; side: number },
) {
  const { x, y, r, type, angle, side } = item
  if (r <= 0) return
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(r, r)
  if (side) {
    ctx.beginPath()
    ctx.rect(side < 0 ? -1.1 : 0, -1.1, 1.1, 2.2)
    ctx.clip()
  }
  const shade = ctx.createRadialGradient(-0.34, -0.42, 0.04, 0, 0, 1)
  shade.addColorStop(0, '#fffbd9')
  shade.addColorStop(0.45, palette[type])
  shade.addColorStop(1, palette[type])
  ctx.fillStyle = shade
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, 2 * Math.PI)
  ctx.fill()
  ctx.lineWidth = 0.055
  ctx.strokeStyle = '#ffffffa6'
  ctx.stroke()
  if (type === 0) {
    ctx.strokeStyle = '#0c84597a'
    ctx.lineWidth = 0.11
    for (const i of [-1, 0, 1]) {
      ctx.beginPath()
      ctx.moveTo(0, -0.96)
      ctx.bezierCurveTo(i, -0.45, i, 0.45, 0, 0.96)
      ctx.stroke()
    }
  }
  if (side) {
    ctx.fillStyle = type === 0 ? '#ff6260' : '#fff5c1'
    ctx.beginPath()
    ctx.ellipse(0, 0, 0.3, 0.87, 0, 0, 2 * Math.PI)
    ctx.fill()
  } else {
    ctx.fillStyle = '#31945c'
    ctx.beginPath()
    ctx.ellipse(0.25, -1, 0.36, 0.16, -0.55, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.restore()
}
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
    fx = el.getContext('2d')
  if (!fx) return
  const ctx = fx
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
    if (ctx.canvas.width !== w || ctx.canvas.height !== h) {
      ctx.canvas.width = w
      ctx.canvas.height = h
    }
    ctx.clearRect(0, 0, w, h)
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
    for (const item of items) draw(ctx, item)
  }
  frame = requestAnimationFrame(animate)
  cleanup = () => {
    cancelAnimationFrame(frame)
    el.onpointerdown = null
  }
})
onUnmounted(() => cleanup())
</script>
<template>
  <div class="scenery"><i /><b /></div>
  <canvas ref="canvas" aria-hidden="true" />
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
