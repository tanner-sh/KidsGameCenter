<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Eraser, Undo2 } from '@lucide/vue'
import { get, set } from 'idb-keyval'
import { progressKey, colors } from '../../platform'
const canvas = ref<HTMLCanvasElement>(),
  ink = ref(colors[0])
type Line = { color: string; points: number[][] }
const lines: Line[] = [],
  active = new Map<number, Line>()
function render() {
  const el = canvas.value!,
    ctx = el.getContext('2d')!
  ctx.clearRect(0, 0, el.width, el.height)
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const line of lines) {
    ctx.strokeStyle = line.color
    ctx.lineWidth = line.color === 'white' ? 75 : 24
    ctx.beginPath()
    const [x, y] = line.points[0]
    ctx.moveTo(x + 0.1, y)
    for (const [a, b] of line.points) ctx.lineTo(a, b)
    ctx.stroke()
  }
}
const key = progressKey('draw')
function persist() {
  void set(key, lines).catch(() => {})
}
onMounted(async () => {
  const stored = await get<Line[]>(key).catch(() => undefined)
  if (stored && canvas.value && !lines.length) {
    lines.push(...stored)
    render()
  }
})
function draw(e: PointerEvent) {
  const el = canvas.value!,
    rect = el.getBoundingClientRect()
  if (e.type === 'pointerdown') {
    el.setPointerCapture(e.pointerId)
    const line = { color: ink.value, points: [] }
    active.set(e.pointerId, line)
    lines.push(line)
  }
  const line = active.get(e.pointerId)
  if (!line) return
  line.points.push([
    ((e.clientX - rect.x) * el.width) / rect.width,
    ((e.clientY - rect.y) * el.height) / rect.height,
  ])
  render()
}
</script>
<template>
  <div class="center">
    <canvas
      width="1800"
      height="1100"
      ref="canvas"
      @pointerdown="draw"
      @pointermove="draw"
      @lostpointercapture="
        (e) => {
          active.delete(e.pointerId)
          persist()
        }
      "
    ></canvas>
    <div class="paints">
      <button
        v-for="c in [...colors, '#59372a', 'white']"
        :key="c"
        :style="{ background: c }"
        :class="{ chosen: c === ink }"
        aria-label="画笔"
        @click="ink = c"
      >
        <Eraser v-if="c === 'white'" />
      </button>
      <button
        aria-label="撤销"
        @click="
          () => {
            lines.pop()
            render()
            persist()
          }
        "
      >
        <Undo2 />
      </button>
    </div>
  </div>
</template>
<style scoped>
canvas {
  background: white;
  width: 95%;
  height: calc(94% - 86px);
  border-radius: 22px;
}
.paints {
  display: flex;
  gap: 1.2vw;
  margin-top: 18px;
}
.paints button {
  border: 3px solid white;
  background: #fff9db;
  width: min(8vw, 60px);
  aspect-ratio: 1;
  border-radius: 50%;
}
.chosen {
  outline: 4px solid #693829;
  transform: translateY(-6px);
}
</style>
