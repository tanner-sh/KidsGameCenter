<script lang="ts">
// 4 阵营太空配色 + 色弱友好图案
export const PALETTE = [
  { fill: '#ff6b7a', dark: '#c7384d', glow: 'rgba(255,107,122,0.35)', name: '火星红', shape: 'circle' },
  { fill: '#ffd147', dark: '#c79210', glow: 'rgba(255,209,71,0.35)', name: '土星黄', shape: 'star' },
  { fill: '#45c7ff', dark: '#1382bd', glow: 'rgba(69,199,255,0.35)', name: '海王蓝', shape: 'heart' },
  { fill: '#56e39f', dark: '#1a9e60', glow: 'rgba(86,227,159,0.35)', name: '翡翠绿', shape: 'diamond' },
]

export const THEME_STYLES: Record<
  string,
  { name: string; stops: [string, string, string]; accent: string }
> = {
  cosmos: { name: '🌌 银河星海', stops: ['#1d2a64', '#10183e', '#080c22'], accent: '#7da2ff' },
  candy: { name: '🪐 糖果土星', stops: ['#4c2368', '#2a164a', '#160b2b'], accent: '#ff9de2' },
  aurora: { name: '🌠 极光湾', stops: ['#0c7568', '#34417b', '#210c43'], accent: '#77ffe1' },
  sunset: { name: '☀️ 阳光星云', stops: ['#174b69', '#122f4d', '#0b1b33'], accent: '#ffd166' },
}

export const SHIP_META = [
  { id: 'rocket', icon: '🚀', label: '小火箭' },
  { id: 'ufo', icon: '🛸', label: '小飞碟' },
  { id: 'whale', icon: '🐳', label: '星际鲸' },
  { id: 'comet', icon: '☄️', label: '彩虹星' },
  { id: 'saturn', icon: '🪐', label: '环星号' },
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
  isMystery,
  isStarTile,
  route,
} from '../../../shared/ludo.mjs'

export type PlayerView = {
  color: number
  name: string
  avatar: string
  ship?: string
  ai: number
  pos: number[]
  shield?: boolean[]
  stars?: number
  boost?: boolean
  landingShield?: boolean
  rank: number
}

const props = defineProps<{
  players: PlayerView[]
  turn: number
  roll: number
  level: number
  theme?: string
  movable: number[]
  canPick: boolean
  nudge?: boolean
  bumping?: string | null
  boosting?: string | null
  toast?: string
}>()

const emit = defineEmits<{ pick: [plane: number] }>()

const CELL = 100
const cx = (gx: number) => gx * CELL + 50
const cy = (gy: number) => gy * CELL + 50
const themeStyle = computed(() => THEME_STYLES[props.theme || 'cosmos'] || THEME_STYLES.cosmos)

// 固定星空点缀
const stars = Array.from({ length: 48 }, (_, i) => ({
  x: ((i * 197 + 83) % 1360) + 20,
  y: ((i * 313 + 47) % 1360) + 20,
  r: 1.8 + (i % 3) * 1.2,
  o: 0.35 + (i % 4) * 0.16,
}))

// 外圈 52 格
const outerTiles = Array.from({ length: RING }, (_, abs) => {
  const [gx, gy] = ringCell(abs)
  const safe = isSafe(abs)
  const mystery = isMystery(abs)
  const starTile = isStarTile(abs)
  const owner = safe ? Math.floor(abs / 13) : abs % 4
  const wormholeColor = [0, 1, 2, 3].find((c) => absolute(c, FLIGHT_FROM) === abs)
  return { abs, gx, gy, x: cx(gx), y: cy(gy), owner, safe, mystery, starTile, wormholeColor }
})

// 4 条虫洞飞跃虚线弧
const wormholes = [0, 1, 2, 3].map((c) => {
  const [x1, y1] = ringCell(absolute(c, FLIGHT_FROM))
  const [x2, y2] = ringCell(absolute(c, FLIGHT_TO))
  const p1 = [cx(x1), cy(y1)]
  const p2 = [cx(x2), cy(y2)]
  const mx = ((p1[0] + p2[0]) / 2) * 0.65 + 700 * 0.35
  const my = ((p1[1] + p2[1]) / 2) * 0.65 + 700 * 0.35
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
const lanes = computed(() =>
  [0, 1, 2, 3].map((c) => ({
    color: c,
    cells: laneCells(c).map(([gx, gy]) => ({ x: cx(gx), y: cy(gy) })),
    goal: (() => {
      const [gx, gy] = goalCell(c)
      return { x: cx(gx), y: cy(gy) }
    })(),
    pads: homeSpots(c, props.level === 1 ? 2 : 4).map(([gx, gy]) => ({ x: cx(gx), y: cy(gy) })),
  })),
)

// 计算所有小飞船坐标
const ships = computed(() => {
  const groups = new Map<
    string,
    {
      pi: number
      plane: number
      color: number
      ship: string
      shield: boolean
      pos: number
      gx: number
      gy: number
    }[]
  >()
  props.players.forEach((p, pi) => {
    p.pos.forEach((pos, plane) => {
      const [gx, gy] = cellOf(p.color, pos, plane)
      const key = pos === HANGAR ? `h-${p.color}-${plane}` : `${gx.toFixed(1)},${gy.toFixed(1)}`
      const list = groups.get(key) || []
      list.push({
        pi,
        plane,
        color: p.color,
        ship: p.ship || 'rocket',
        shield: !!p.shield?.[plane],
        pos,
        gx,
        gy,
      })
      groups.set(key, list)
    })
  })
  const out: {
    id: string
    pi: number
    plane: number
    color: number
    ship: string
    shield: boolean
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
        ship: item.ship,
        shield: item.shield,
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
  return out.sort((a, b) => Number(a.movable) - Number(b.movable))
})

// 落点虚影预览
const previews = computed(() => {
  if (!props.canPick || !props.roll) return []
  const p = props.players[props.turn]
  if (!p) return []
  return props.movable.map((plane) => {
    const pos = p.pos[plane]
    const { path, final: to, mystery } = route(props.level, pos, props.roll, p.color, p.landingShield)
    const points = path
      .map((n) => {
        const [x, y] = cellOf(p.color, n, plane)
        return cx(x) + ',' + cy(y)
      })
      .join(' ')
    const [gx, gy] = cellOf(p.color, to, plane)
    return { plane, mystery, points, x: cx(gx), y: cy(gy), color: PALETTE[p.color].fill }
  })
})
</script>

<template>
  <div class="board-stage">
    <svg class="space-board" viewBox="0 0 1400 1400" role="img" aria-label="太空飞行棋棋盘">
      <defs>
        <radialGradient id="cosmosBg" cx="50%" cy="50%" r="68%">
          <stop offset="0%" :stop-color="themeStyle.stops[0]" />
          <stop offset="65%" :stop-color="themeStyle.stops[1]" />
          <stop offset="100%" :stop-color="themeStyle.stops[2]" />
        </radialGradient>
        <radialGradient id="stationGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fff4b8" />
          <stop offset="45%" stop-color="#ffb830" stop-opacity="0.72" />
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

      <!-- 背景装饰土星与星座 -->
      <g opacity="0.22" pointer-events="none">
        <circle cx="535" cy="525" r="32" fill="#ffd166" />
        <ellipse
          cx="535"
          cy="525"
          rx="62"
          ry="16"
          fill="none"
          stroke="#fff3b0"
          stroke-width="5"
          transform="rotate(-22 535 525)"
        />
        <circle cx="875" cy="875" r="26" fill="#7da2ff" />
        <ellipse
          cx="875"
          cy="875"
          rx="50"
          ry="13"
          fill="none"
          stroke="#c8dcff"
          stroke-width="4"
          transform="rotate(18 875 875)"
        />
      </g>

      <!-- 闪烁星星 -->
      <circle
        v-for="(s, i) in stars"
        :key="'st-' + i"
        :cx="s.x"
        :cy="s.y"
        :r="s.r"
        fill="#ffffff"
        :opacity="s.o"
      />

      <!-- 虫洞飞跃航线 -->
      <g opacity="0.58">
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
          stroke-opacity="0.72"
        />
        <ellipse
          :cx="h.x + h.w / 2"
          :cy="h.y + h.h / 2"
          rx="128"
          ry="52"
          fill="none"
          :stroke="PALETTE[h.color].fill"
          stroke-width="3"
          stroke-opacity="0.24"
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
            fill="rgba(12,18,46,0.75)"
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
        <rect
          :x="l.goal.x - 42"
          :y="l.goal.y - 42"
          width="84"
          height="84"
          rx="22"
          :fill="PALETTE[l.color].fill"
          fill-opacity="0.52"
          stroke="#fff3b0"
          stroke-width="4"
        />
      </g>

      <!-- 中央太空站 -->
      <g class="station" transform="translate(700 700)">
        <circle r="150" fill="url(#stationGlow)" />
        <polygon
          points="0,-56 15,-17 56,-17 23,8 35,48 0,25 -35,48 -23,8 -56,-17 -15,-17"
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
          :fill="t.mystery ? '#ffb703' : t.starTile ? '#7c5cff' : PALETTE[t.owner].fill"
          :fill-opacity="t.safe || t.mystery ? 0.9 : t.starTile ? 0.55 : 0.24"
          :stroke="t.safe || t.mystery ? '#ffffff' : t.starTile ? '#ffe066' : PALETTE[t.owner].fill"
          :stroke-width="t.safe || t.mystery ? 5 : 3.5"
        />
        <text
          v-if="t.safe"
          :x="t.x"
          :y="t.y + 11"
          text-anchor="middle"
          font-size="34"
          fill="#ffffff"
          aria-hidden="true"
        >
          ★
        </text>
        <text
          v-else-if="t.mystery"
          :x="t.x"
          :y="t.y + 13"
          text-anchor="middle"
          font-size="38"
          font-weight="900"
          fill="#1f1400"
          aria-hidden="true"
        >
          ?
        </text>
        <text
          v-else-if="t.starTile"
          :x="t.x"
          :y="t.y + 11"
          text-anchor="middle"
          font-size="32"
          fill="#ffe066"
          aria-hidden="true"
        >
          ⚡
        </text>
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
        <polyline
          :points="pr.points"
          stroke="#fff"
          stroke-width="7"
          stroke-dasharray="10 7"
          fill="none"
        />
        <text :x="pr.x" :y="pr.y - 35" font-size="32" fill="white" text-anchor="middle">
          {{ pr.mystery ? '？' : pr.plane + 1 }}
        </text>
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

      <!-- 卡通小飞船（4 种造型 + 能量护盾） -->
      <g
        v-for="s in ships"
        :key="s.id"
        class="ship"
        :class="{
          movable: s.movable,
          nudge: s.movable && nudge,
          bumping: s.bumping,
          boosting: s.boosting,
          home: s.home,
        }"
        :style="{ transform: `translate(${s.x}px, ${s.y}px) scale(${s.scale})` }"
        :role="s.movable ? 'button' : undefined"
        :tabindex="s.movable ? 0 : undefined"
        :aria-label="s.movable ? `移动第 ${s.plane + 1} 号小飞船` : undefined"
        @click="s.movable && emit('pick', s.plane)"
        @keydown.enter.prevent="s.movable && emit('pick', s.plane)"
        @keydown.space.prevent="s.movable && emit('pick', s.plane)"
      >
        <circle
          v-if="s.movable"
          r="56"
          :fill="PALETTE[s.color].fill"
          fill-opacity="0.22"
          class="pick-aura"
        />
        <circle
          v-if="s.movable"
          r="46"
          fill="none"
          stroke="#ffffff"
          stroke-width="5"
          stroke-dasharray="12 8"
          class="pick-ring"
        />

        <!-- 能量泡泡护盾 -->
        <circle
          v-if="s.shield"
          r="42"
          fill="rgba(110, 231, 255, 0.22)"
          stroke="#72f2ff"
          stroke-width="4"
          class="shield-bubble"
        />

        <g class="ship-body">
          <!-- 造型 1: 外星飞碟 UFO -->
          <path v-if="s.boosting" d="M-12 16 Q-5 72 0 82 Q12 42 12 16" fill="#ffd55f" />
          <template v-if="s.ship === 'saturn'">
            <circle r="26" :fill="PALETTE[s.color].fill" stroke="#fff" stroke-width="5" />
            <ellipse
              rx="40"
              ry="10"
              stroke="#ffcf55"
              stroke-width="8"
              fill="none"
              transform="rotate(-22)"
            />
          </template>
          <template v-else-if="s.ship === 'ufo'">
            <ellipse
              cx="0"
              cy="8"
              rx="32"
              ry="14"
              :fill="PALETTE[s.color].fill"
              stroke="#ffffff"
              stroke-width="4"
            />
            <path
              d="M -18 4 C -18 -20 18 -20 18 4 Z"
              fill="#dff6ff"
              stroke="#ffffff"
              stroke-width="3.5"
            />
            <circle cx="-16" cy="9" r="3.5" fill="#ffe066" />
            <circle cx="0" cy="12" r="3.5" fill="#ffe066" />
            <circle cx="16" cy="9" r="3.5" fill="#ffe066" />
          </template>

          <!-- 造型 2: 星际小鲸鱼 -->
          <template v-else-if="s.ship === 'whale'">
            <path d="M -26 6 L -38 -8 L -32 14 Z" :fill="PALETTE[s.color].dark" />
            <ellipse
              cx="2"
              cy="4"
              rx="28"
              ry="22"
              :fill="PALETTE[s.color].fill"
              stroke="#ffffff"
              stroke-width="4"
            />
            <path d="M -14 14 Q 2 24 22 14" fill="#e8f7ff" />
            <circle cx="10" cy="-2" r="3" fill="#253263" />
            <path
              d="M 4 -20 Q 8 -34 14 -24"
              fill="none"
              stroke="#9be7ff"
              stroke-width="4"
              stroke-linecap="round"
            />
          </template>

          <!-- 造型 3: 彩虹流星 -->
          <template v-else-if="s.ship === 'comet'">
            <path d="M -14 18 L 0 42 L 14 18 Z" fill="#ffe066" class="flame" />
            <polygon
              points="0,-34 10,-10 34,-8 16,8 22,30 0,18 -22,30 -16,8 -34,-8 -10,-10"
              :fill="PALETTE[s.color].fill"
              stroke="#ffffff"
              stroke-width="4"
              stroke-linejoin="round"
            />
            <circle cx="-6" cy="-2" r="2.6" fill="#253263" />
            <circle cx="6" cy="-2" r="2.6" fill="#253263" />
            <path
              d="M -5 5 Q 0 10 5 5"
              fill="none"
              stroke="#253263"
              stroke-width="2.2"
              stroke-linecap="round"
            />
          </template>

          <!-- 默认造型: 经典小火箭 -->
          <template v-else>
            <path v-if="!s.home" d="M -11 26 Q 0 46 11 26 Z" fill="#ffae34" class="flame" />
            <path d="M -22 10 L -34 26 L -14 24 Z" :fill="PALETTE[s.color].dark" />
            <path d="M 22 10 L 34 26 L 14 24 Z" :fill="PALETTE[s.color].dark" />
            <path
              d="M 0 -36 C 20 -24 24 0 22 24 L -22 24 C -24 0 -20 -24 0 -36 Z"
              :fill="PALETTE[s.color].fill"
              stroke="#ffffff"
              stroke-width="4"
              stroke-linejoin="round"
            />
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
              <path
                d="M -4 1 Q 0 5 4 1"
                fill="none"
                stroke="#253263"
                stroke-width="2"
                stroke-linecap="round"
              />
            </template>
          </template>

          <!-- 色弱友好形状徽章 -->
          <circle v-if="PALETTE[s.color].shape === 'circle'" cx="0" cy="17" r="4.2" fill="#ffffff" />
          <polygon
            v-else-if="PALETTE[s.color].shape === 'star'"
            points="0,12 2,16 6,16 3,19 4,23 0,20 -4,23 -3,19 -6,16 -2,16"
            fill="#ffffff"
          />
          <path
            v-else-if="PALETTE[s.color].shape === 'heart'"
            d="M 0 23 C -6 18 -6 13 -2.5 13 C -1 13 0 15 0 15 C 0 15 1 13 2.5 13 C 6 13 6 18 0 23 Z"
            fill="#ffffff"
          />
          <polygon v-else points="0,12 5,17 0,22 -5,17" fill="#ffffff" />
        </g>
      </g>
    </svg>

    <!-- 奇遇事件浮动气泡 -->
    <div v-if="toast" class="event-toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.board-stage {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
}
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
.event-toast {
  position: absolute;
  top: 10%;
  left: 50%;
  transform: translateX(-50%);
  padding: 12px 22px;
  border-radius: 999px;
  background: linear-gradient(135deg, #ffe066, #ff9f43);
  color: #1f1400;
  font-size: clamp(1rem, 2.4vw, 1.35rem);
  font-weight: 900;
  white-space: nowrap;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
  border: 3px solid #ffffff;
  pointer-events: none;
  animation: popToast 0.35s cubic-bezier(0.2, 1.4, 0.4, 1);
}
@keyframes popToast {
  from {
    opacity: 0;
    transform: translate(-50%, 16px) scale(0.8);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0) scale(1);
  }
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
  animation: warp 0.42s ease-out;
}
.pick-aura,
.preview-ring {
  animation: aura 1.1s ease-in-out infinite;
}
.pick-ring {
  animation: orbit 4s linear infinite;
}
.shield-bubble {
  animation: aura 1.5s ease-in-out infinite;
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
    opacity: 0.92;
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
@keyframes warp {
  30% {
    transform: rotate(-22deg) scale(0.24);
  }
  72% {
    transform: rotate(18deg) scale(1.25);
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
