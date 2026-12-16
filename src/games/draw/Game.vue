<script setup lang="ts">
import { useGame } from '../../sdk'
import { onMounted, ref, watch, shallowReactive } from 'vue'
import { Eraser, Undo2 } from '@lucide/vue'
import { surface } from '../../engines/canvas'
import { colors } from '../../sdk'
const game = useGame()

const canvas = ref<HTMLCanvasElement>(),
  ink = ref(colors[0])
type Line = { color: string; points: number[][] }
const lines: Line[] = [],
  active = shallowReactive(new Map<number, Line>())
function render() {
  const el = canvas.value!,
    ctx = surface(el, 1800, 1100)
  ctx.clearRect(0, 0, el.width, el.height)
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const line of lines) stroke(ctx, line)
}
function stroke(ctx: CanvasRenderingContext2D, line: Line) {
  ctx.strokeStyle = line.color
  ctx.lineWidth = line.color === 'white' ? 75 : 24
  ctx.beginPath()
  const [x, y] = line.points[0]
  ctx.moveTo(x + 0.1, y)
  for (const [a, b] of line.points) ctx.lineTo(a, b)
  ctx.stroke()
}

const pages = ['progress', 'second', 'third']
const page = ref(0),
  loading = ref(false)
const props = defineProps<{ paused: boolean }>()
function persist() {
  if (!game.signal.aborted && !loading.value) void game.storage.save(game.progressSlot, lines)
}
watch(
  () => props.paused,
  (paused) => {
    if (paused && active.size) {
      active.clear()
      persist()
    }
  },
)
async function openPage(n: number) {
  if (loading.value || active.size) return
  loading.value = true
  try {
    const stored = await game.storage.load<Line[]>(pages[n])
    lines.length = 0
    if (stored) for (const line of stored) lines.push(line)
    page.value = n
    game.progressSlot = pages[n]
    render()
  } finally {
    loading.value = false
  }
}
onMounted(() => game.defer(openPage(0)))
function draw(e: PointerEvent) {
  if (loading.value || !game.active) return
  const el = canvas.value!
  if (e.type === 'pointerdown') {
    el.setPointerCapture(e.pointerId)
    const line = { color: ink.value, points: [] }
    active.set(e.pointerId, line)
    lines.push(line)
  }
  const line = active.get(e.pointerId)
  if (!line) return
  const { x, y } = game.input.point(e, el, el.width, el.height)
  line.points.push([x, y])
  const ctx = el.getContext('2d')!
  ctx.lineCap = ctx.lineJoin = 'round'
  stroke(ctx, { color: line.color, points: line.points.slice(-2) })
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
      <button aria-label="切换画作" :disabled="loading" @click="openPage((page + 1) % pages.length)">
        {{ page + 1 }}/3
      </button>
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
        :disabled="loading || active.size > 0"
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
  width: min(7.2vw, 60px);
  font-size: min(3vw, 18px);
  aspect-ratio: 1;
  border-radius: 50%;
}
.chosen {
  outline: 4px solid #693829;
  transform: translateY(-6px);
}
</style>
