<script setup lang="ts">
import Matter from 'matter-js'
import { onMounted, onUnmounted, ref } from 'vue'
import { colors, note, type PlayProps } from '../../platform'
const props = defineProps<PlayProps>(),
  canvas = ref<HTMLCanvasElement>()
const { Engine, Bodies, Composite } = Matter,
  engine = Engine.create()
let frame = 0,
  w = 0,
  h = 0,
  observer: ResizeObserver,
  last = 0
function resize() {
  const el = canvas.value!
  w = el.clientWidth
  h = el.clientHeight
  el.width = w * 2
  el.height = h * 2
  Composite.clear(engine.world, false)
  const wall = { isStatic: true },
    pegs = []
  for (let y = 0; y < 4; y++)
    for (let x = 1; x < 8; x++)
      pegs.push(
        Bodies.circle(
          ((x + (y % 2 ? 0.38 : -0.38)) * w) / 8,
          h * (0.3 + y * 0.14),
          Math.min(h, w) * 0.021,
          wall,
        ),
      )
  Composite.add(engine.world, [
    ...pegs,
    Bodies.rectangle(w / 2, h + 20, w, 40, wall),
    Bodies.rectangle(-20, h / 2, 40, h * 3, wall),
    Bodies.rectangle(w + 20, h / 2, 40, h * 3, wall),
  ])
}
function drop(e: PointerEvent) {
  if (props.paused) return
  const balls = engine.world.bodies.filter((b) => !b.isStatic)
  if (balls.length >= 35) Composite.remove(engine.world, balls[0])
  const r = Math.min(w, h) * 0.036
  const ball = Bodies.circle(Math.min(w - r, Math.max(r, e.offsetX)), r, r, {
    restitution: 0.79,
    render: { fillStyle: colors[balls.length % 7] },
  })
  Composite.add(engine.world, ball)
  note(480 + Math.random() * 240)
}
function loop(time: number) {
  frame = requestAnimationFrame(loop)
  if (props.paused || time - last < 14) return
  last = time
  Engine.update(engine, 1000 / 60)
  const ctx = canvas.value!.getContext('2d')!
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, w, h)
  for (const b of engine.world.bodies) {
    const r = b.circleRadius
    if (!r) continue
    const { x, y } = b.position
    ctx.fillStyle = b.isStatic ? '#fff9ce' : b.render.fillStyle!
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
    ctx.strokeStyle = b.isStatic ? '#d8b368' : '#fff'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.24, 0, Math.PI * 2)
    ctx.fill()
  }
}
onMounted(() => {
  observer = new ResizeObserver(resize)
  observer.observe(canvas.value!)
  resize()
  loop(0)
})
onUnmounted(() => {
  cancelAnimationFrame(frame)
  observer.disconnect()
  Engine.clear(engine)
})
</script>
<template><canvas ref="canvas" style="width: 100%; height: 100%" @pointerdown="drop" /></template>
