<script setup lang="ts">
import { useGame } from '../../sdk'
import { physics } from '../../engines/physics'
import { surface } from '../../engines/canvas'
import Matter from 'matter-js'
import { onMounted, onUnmounted, ref } from 'vue'
import { colors, type PlayProps } from '../../sdk'
const game = useGame()

const props = defineProps<PlayProps>(),
  canvas = ref<HTMLCanvasElement>()
const { Bodies, Composite } = Matter,
  engine = physics(game)
let w = 0,
  h = 0,
  observer: ResizeObserver
function resize() {
  const el = canvas.value!
  if (!el.clientWidth || !el.clientHeight) return
  const balls = engine.world.bodies.filter((b) => !b.isStatic)
  const oldW = w,
    oldH = h
  w = el.clientWidth
  h = el.clientHeight
  for (const ball of balls) {
    const ratio = Math.min(w, h) / Math.min(oldW, oldH)
    Matter.Body.scale(ball, ratio, ratio)
    Matter.Body.setPosition(ball, { x: (ball.position.x * w) / oldW, y: (ball.position.y * h) / oldH })
  }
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
    ...balls,
    ...pegs,
    Bodies.rectangle(w / 2, h + 20, w, 40, wall),
    Bodies.rectangle(-20, h / 2, 40, h * 3, wall),
    Bodies.rectangle(w + 20, h / 2, 40, h * 3, wall),
  ])
}
function drop(e: PointerEvent) {
  if (props.paused) return
  const balls = engine.world.bodies.filter((b) => !b.isStatic)
  for (const b of balls.slice(0, Math.max(0, balls.length - game.loop.quality.bodies + 1)))
    Composite.remove(engine.world, b)
  const r = Math.min(w, h) * 0.036
  const ball = Bodies.circle(Math.min(w - r, Math.max(r, e.offsetX)), r, r, {
    restitution: 0.79,
    render: { fillStyle: colors[balls.length % 7] },
  })
  Composite.add(engine.world, ball)
  game.audio.note(480 + Math.random() * 240)
}
function loop() {
  const ctx = surface(canvas.value!, w, h, game.loop.ratio)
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
  game.loop.frame(loop)
})
onUnmounted(() => {
  observer.disconnect()
})
</script>
<template><canvas ref="canvas" style="width: 100%; height: 100%" @pointerdown="drop" /></template>
