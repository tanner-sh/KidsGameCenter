<script lang="ts">
// 4 阵营太空配色 + 色弱友好图案
export const PALETTE = [
  { fill: '#ff6b7a', dark: '#c7384d', glow: 'rgba(255,107,122,0.35)', name: '火星红', shape: 'circle' },
  { fill: '#ffd147', dark: '#c79210', glow: 'rgba(255,209,71,0.35)', name: '土星黄', shape: 'star' },
  { fill: '#45c7ff', dark: '#1382bd', glow: 'rgba(69,199,255,0.35)', name: '海王蓝', shape: 'heart' },
  { fill: '#56e39f', dark: '#1a9e60', glow: 'rgba(86,227,159,0.35)', name: '翡翠绿', shape: 'diamond' },
]
</script>
<script setup lang="ts">
import { computed } from 'vue'
import {
  RING,
  GOAL,
  HANGAR,
  FLIGHT_FROM,
  FLIGHT_TO,
  ringCell,
  laneCells,
  goalCell,
  homeSpots,
  cellOf,
  absolute,
  isSafe,
  advance,
} from '../../../shared/ludo.mjs'

export type PlayerView = {
  color: number
  name: string
  avatar: string
  ai: number
  pos: number[]
  rank: number
}

const props = defineProps<{
  players: PlayerView[]
  turn: number
  roll: number
  level: number
  movable: number[]
  canPick: boolean
  nudge?: boolean
  bumping?: string | null
  boosting?: string | null
}>()

const emit = defineEmits<{ pick: [plane: number] }>()

const CELL = 100
const cx = (gx: number) => gx * CELL + 50
const cy = (gy: number) => gy * CELL + 50

// 固定星空点缀
const stars = Array.from({ length: 42 }, (_, i) => ({
  x: ((i * 197 + 83) % 1360) + 20,
  y: ((i * 313 + 47) % 1360) + 20,
  r: 1.8 + (i % 3) * 1.1,
  o: 0.35 + (i % 4) * 0.16,
}))

// 外圈 52 格：与同色跳格规则一致（每 4 格同色，0/13/26/39 为各阵营起飞安全格）
const outerTiles = Array.from({ length: RING }, (_, abs) => {
  const [gx, gy] = ringCell(abs)
  const safe = isSafe(abs)
  const owner = safe ? Math.floor(abs / 13) : abs % 4
  const wormholeColor = [0, 1, 2, 3].find((c) => absolute(c, FLIGHT_FROM) === abs)
  return { abs, gx, gy, x: cx(gx), y: cy(gy), owner, safe, wormholeColor }
})

// 4 条虫洞飞跃虚线弧
const wormholes = [0, 1, 2, 3].map((c) => {
  const [x1, y1] = ringCell(absolute(c, FLIGHT_FROM))
  const [x2, y2] = ringCell(absolute(c, FLIGHT_TO))
  const p1 = [cx(x1), cy(y1)]
  const p2 = [cx(x2), cy(y2)]
  // 向棋盘中心略微弯曲
  const mx = (p1[0] + p2[0]) / 2 * 0.65 + 700 * 0.35
  const my = (p1[1] + p2[1]) / 2 * 0.65 + 700 * 0.35
  return { color: c, d: `M ${p1[0]} ${p1[1]} Q ${mx} ${my} ${p2[0]} ${p2[1]}` }
})

// 4 个停机坪位置
const hangars = [
  { color: 0, x: 135, y: 135, w: 345, h: 345 },
  { color: 1, x: 920, y: 135, w: 345, h: 345 },
  { color: 2, x: 920, y: 920, w: 345, h: 345 },
  { color: 3, x: 135, y: 920, w: 345, h: 345 },
]

// 4 条回家跑道
const lanes = [0, 1, 2, 3].map((c) => ({
  color: c,
  cells: laneCells(c).map(([gx, gy]) => ({ x: cx(gx), y: cy(gy) })),
  goal: (() => {
    const [gx, gy] = goalCell(c)
    return { x: cx(gx), y: cy(gy) }
  })(),
  pads: homeSpots(c, props.level === 1 ? 2 : 4).map(([gx, gy]) => ({ x: cx(gx), y: cy(gy) })),
}))

// 计算所有小飞船坐标（同格多架时自动微调错开）
const ships = computed(() => {
  const groups = new Map<string, { pi: number; plane: number; color: number; pos: number; gx: number; gy: number }[]>()
  props.players.forEach((p, pi) => {
    p.pos.forEach((pos, plane) => {
      const [gx, gy] = cellOf(p.color, pos, plane)
      const key = pos === HANGAR ? `h-${p.color}-${plane}` : `${gx.toFixed(1)},${gy.toFixed(1)}`
      const list = groups.get(key) || []
      list.push({ pi, plane, color: p.color, pos, gx, gy })
      groups.set(key, list)
    })
  })
  const out: {
    id: string
    pi: number
    plane: number
    color: number
    pos: number
    x: number
    y: number
    scale: number
    movable: boolean
    home: boolean
    bumping: boolean
    boosting: boolean
  }[] = []
  const offsets: [number, number][] = [
    [-18, -14],
    [18, 14],
    [18, -14],
    [-18, 14],
  ]
  for (const list of groups.values()) {
    list.forEach((item, idx) => {
      const [ox, oy] = list.length > 1 ? offsets[idx % 4] : [0, 0]
      const movable = props.canPick && item.pi === props.turn && props.movable.includes(item.plane)
      const id = `${item.pi}-${item.plane}`
      out.push({
        id,
        pi: item.pi,
        plane: item.plane,
        color: item.color,
        pos: item.pos,
        x: cx(item.gx) + ox,
        y: cy(item.gy) + oy,
        scale: list.length > 1 ? 0.84 : 1,
        movable,
        home: item.pos === GOAL,
        bumping: props.bumping === id,
        boosting: props.boosting === id,
      })
    })
  }
  // 把可点击的飞船排在最上层
  return out.sort((a, b) => Number(a.movable) - Number(b.movable))
})

// 落点虚影预览
const previews = computed(() => {
  if (!props.canPick || !props.roll) return []
  const p = props.players[props.turn]
  if (!p) return []
  return props.movable.map((plane) => {
    const pos = p.pos[plane]
    const to = advance(props.level, pos, props.roll)
    const [gx, gy] = cellOf(p.color, to, plane)
    return { plane, x: cx(gx), y: cy(gy), color: PALETTE[p.color].fill }
  })
})
</script>

<template>
  <svg class="space-board" viewBox="0 0 1400 1400" role="img" aria-label="太空飞行棋棋盘">
    <defs>
      <radialGradient id="cosmosBg" cx="50%" cy="50%" r="68%">
        <stop offset="0%" stop-color="#192354" />
        <stop offset="65%" stop-color="#0f1638" />
        <stop offset="100%" stop-color="#090d24" />
      </radialGradient>
      <radialGradient id="stationGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fff4b8" />
        <stop offset="45%" stop-color="#ffb830" stop-opacity="0.7" />
        <stop offset="100%" stop-color="#ff8c1a" stop-opacity="0" />
      </radialGradient>
    </defs>

    <!-- 深空背景 -->
    <rect x="0" y="0" width="1400" height="1400" rx="44" fill="url(#cosmosBg)" />

    <!-- 四象限星云柔光 -->
    <circle cx="310" cy="310" r="240" :fill="PALETTE[0].glow" opacity="0.35" />
    <circle cx="1090" cy="310" r="240" :fill="PALETTE[1].glow" opacity="0.35" />
    <circle cx="1090" cy="1090" r="240" :fill="PALETTE[2].glow" opacity="0.35" />
    <circle cx="310" cy="1090" r="240" :fill="PALETTE[3].glow" opacity="0.35" />

    <!-- 闪烁星星 -->
    <circle v-for="(s, i) in stars" :key="'st-' + i" :cx="s.x" :cy="s.y" :r="s.r" fill="#ffffff" :opacity="s.o" />

    <!-- 虫洞飞跃航线 -->
    <g opacity="0.55">
      <path
        v-for="w in wormholes"
        :key="'wh-' + w.color"
        :d="w.d"
        fill="none"
        :stroke="PALETTE[w.color].fill"
        stroke-width="8"
        stroke-dasharray="14 14"
        stroke-linecap="round"
      />
    </g>

    <!-- 4 个太空停机坪 -->
    <g v-for="h in hangars" :key="'hg-' + h.color">
      <rect
        :x="h.x"
        :y="h.y"
        :width="h.w"
        :height="h.h"
        rx="44"
        fill="rgba(255,255,255,0.06)"
        :stroke="PALETTE[h.color].fill"
        stroke-width="5"
        stroke-opacity="0.7"
      />
      <!-- 基地星环装饰 -->
      <ellipse
        :cx="h.x + h.w / 2"
        :cy="h.y + h.h / 2"
        rx="128"
        ry="52"
        fill="none"
        :stroke="PALETTE[h.color].fill"
        stroke-width="3"
        stroke-opacity="0.22"
        :transform="`rotate(-18 ${h.x + h.w / 2} ${h.y + h.h / 2})`"
      />
    </g>

    <!-- 停机坪泊位 -->
    <g v-for="l in lanes" :key="'pads-' + l.color">
      <g v-for="(pad, idx) in l.pads" :key="idx">
        <circle
          :cx="pad.x"
          :cy="pad.y"
          r="42"
          fill="rgba(12,18,46,0.8)"
          :stroke="PALETTE[l.color].fill"
          stroke-width="4"
          stroke-dasharray="8 6"
        />
      </g>
    </g>

    <!-- 回家星光跑道 -->
    <g v-for="l in lanes" :key="'lane-' + l.color">
      <rect
        v-for="(c, idx) in l.cells"
        :key="idx"
        :x="c.x - 36"
        :y="c.y - 36"
        width="72"
        height="72"
        rx="20"
        :fill="PALETTE[l.color].fill"
        fill-opacity="0.28"
        :stroke="PALETTE[l.color].fill"
        stroke-width="4"
      />
      <!-- 终点停机位 -->
      <rect
        :x="l.goal.x - 42"
        :y="l.goal.y - 42"
        width="84"
        height="84"
        rx="22"
        :fill="PALETTE[l.color].fill"
        fill-opacity="0.5"
        stroke="#fff3b0"
        stroke-width="4"
      />
    </g>

    <!-- 中央太空站 -->
    <g class="station" transform="translate(700 700)">
      <circle r="145" fill="url(#stationGlow)" />
      <polygon
        points="0,-54 14,-16 54,-16 22,8 34,46 0,24 -34,46 -22,8 -54,-16 -14,-16"
        fill="#ffe066"
        stroke="#fff9db"
        stroke-width="5"
        stroke-linejoin="round"
      />
    </g>

    <!-- 外圈 52 格轨道 -->
    <g v-for="t in outerTiles" :key="'t-' + t.abs">
      <rect
        :x="t.x - 40"
        :y="t.y - 40"
        width="80"
        height="80"
        rx="22"
        :fill="PALETTE[t.owner].fill"
        :fill-opacity="t.safe ? 0.9 : 0.24"
        :stroke="t.safe ? '#ffffff' : PALETTE[t.owner].fill"
        :stroke-width="t.safe ? 5 : 3.5"
      />
      <!-- 起飞安全格星星盾 -->
      <text
        v-if="t.safe"
        :x="t.x"
        :y="t.y + 10"
        text-anchor="middle"
        font-size="34"
        fill="#ffffff"
        aria-hidden="true"
      >
        ★
      </text>
      <!-- 虫洞入口旋涡标记 -->
      <circle
        v-else-if="t.wormholeColor !== undefined"
        :cx="t.x"
        :cy="t.y"
        r="16"
        fill="none"
        stroke="#ffffff"
        stroke-width="4"
        stroke-dasharray="7 5"
      />
    </g>

    <!-- 落点虚影预览 -->
    <g v-for="pr in previews" :key="'pr-' + pr.plane" pointer-events="none">
      <circle
        :cx="pr.x"
        :cy="pr.y"
        r="34"
        fill="none"
        :stroke="pr.color"
        stroke-width="6"
        stroke-dasharray="10 8"
        class="preview-ring"
      />
    </g>

    <!-- 卡通小飞船 -->
    <g
      v-for="s in ships"
      :key="s.id"
      class="ship"
      :class="{ movable: s.movable, nudge: s.movable && nudge, bumping: s.bumping, boosting: s.boosting, home: s.home }"
      :style="{ transform: `translate(${s.x}px, ${s.y}px) scale(${s.scale})` }"
      :role="s.movable ? 'button' : undefined"
      :tabindex="s.movable ? 0 : undefined"
      :aria-label="s.movable ? `移动第 ${s.plane + 1} 号小飞船` : undefined"
      @click="s.movable && emit('pick', s.plane)"
      @keydown.enter.prevent="s.movable && emit('pick', s.plane)"
      @keydown.space.prevent="s.movable && emit('pick', s.plane)"
    >
      <!-- 可点击大光圈 + 触控热区 -->
      <circle v-if="s.movable" r="56" :fill="PALETTE[s.color].fill" fill-opacity="0.22" class="pick-aura" />
      <circle v-if="s.movable" r="46" fill="none" stroke="#ffffff" stroke-width="5" stroke-dasharray="12 8" class="pick-ring" />

      <!-- 飞船主体 -->
      <g class="ship-body">
        <!-- 尾焰 -->
        <path
          v-if="!s.home"
          d="M -11 26 Q 0 46 11 26 Z"
          fill="#ffae34"
          class="flame"
        />
        <!-- 左右尾翼 -->
        <path d="M -22 10 L -34 26 L -14 24 Z" :fill="PALETTE[s.color].dark" />
        <path d="M 22 10 L 34 26 L 14 24 Z" :fill="PALETTE[s.color].dark" />
        <!-- 机身 -->
        <path
          d="M 0 -36 C 20 -24 24 0 22 24 L -22 24 C -24 0 -20 -24 0 -36 Z"
          :fill="PALETTE[s.color].fill"
          stroke="#ffffff"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <!-- 舷窗与表情 -->
        <circle cx="0" cy="-4" r="13" fill="#e8f7ff" stroke="#ffffff" stroke-width="3" />
        <template v-if="s.bumping">
          <text x="0" y="2" text-anchor="middle" font-size="16" fill="#253263">@@</text>
        </template>
        <template v-else-if="s.home">
          <text x="0" y="3" text-anchor="middle" font-size="18" fill="#f59f00">★</text>
        </template>
        <template v-else>
          <circle cx="-4.5" cy="-5" r="2.3" fill="#253263" />
          <circle cx="4.5" cy="-5" r="2.3" fill="#253263" />
          <path d="M -4 1 Q 0 5 4 1" fill="none" stroke="#253263" stroke-width="2" stroke-linecap="round" />
        </template>
        <!-- 色弱友好形状徽章 -->
        <circle v-if="PALETTE[s.color].shape === 'circle'" cx="0" cy="15" r="4.5" fill="#ffffff" />
        <polygon
          v-else-if="PALETTE[s.color].shape === 'star'"
          points="0,9 2,13 6,13 3,16 4,20 0,18 -4,20 -3,16 -6,13 -2,13"
          fill="#ffffff"
        />
        <path
          v-else-if="PALETTE[s.color].shape === 'heart'"
          d="M 0 20 C -7 15 -7 10 -3 10 C -1 10 0 12 0 12 C 0 12 1 10 3 10 C 7 10 7 15 0 20 Z"
          fill="#ffffff"
        />
        <polygon v-else points="0,9 5.5,15 0,21 -5.5,15" fill="#ffffff" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.space-board {
  width: 100%;
  height: 100%;
  max-width: min(88vw, 76vh);
  max-height: min(88vw, 76vh);
  display: block;
  user-select: none;
  touch-action: manipulation;
  filter: drop-shadow(0 12px 28px rgba(0, 0, 0, 0.45));
}
.ship {
  transition: transform 0.24s cubic-bezier(0.25, 1.15, 0.5, 1);
}
.ship.movable {
  cursor: pointer;
}
.ship.movable .ship-body {
  animation: bob 0.85s ease-in-out infinite;
}
.ship.nudge .ship-body {
  animation: bob 0.45s ease-in-out infinite;
}
.ship.bumping .ship-body {
  animation: spinBack 0.45s ease-in-out;
}
.ship.boosting .ship-body {
  animation: boost 0.42s ease-out;
}
.pick-aura {
  animation: aura 1.1s ease-in-out infinite;
}
.pick-ring {
  animation: orbit 4s linear infinite;
}
.preview-ring {
  animation: aura 1s ease-in-out infinite;
}
.flame {
  transform-origin: 0 26px;
  animation: flicker 0.35s ease-in-out infinite;
}
@keyframes bob {
  0%,
  100% {
    transform: translateY(0) scale(1.06);
  }
  50% {
    transform: translateY(-10px) scale(1.12);
  }
}
@keyframes aura {
  0%,
  100% {
    opacity: 0.35;
  }
  50% {
    opacity: 0.9;
  }
}
@keyframes orbit {
  to {
    transform: rotate(360deg);
  }
}
@keyframes spinBack {
  0% {
    transform: rotate(0deg) scale(1.1);
  }
  50% {
    transform: rotate(180deg) scale(0.85);
  }
  100% {
    transform: rotate(360deg) scale(1);
  }
}
@keyframes boost {
  0% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.32) translateY(-14px);
  }
  100% {
    transform: scale(1);
  }
}
@keyframes flicker {
  0%,
  100% {
    transform: scaleY(0.85);
  }
  50% {
    transform: scaleY(1.2);
  }
}
</style>
