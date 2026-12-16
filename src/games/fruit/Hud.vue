<script setup lang="ts">
defineProps<{
  state: 'ready' | 'playing' | 'done'
  mission: boolean
  restored: boolean
  score: number
  seconds: number
  timed: boolean
  allTime: number
  gesture: boolean
  connected: boolean
  notice: string
  showHint: boolean
  big: boolean
  waveName: string
  power: string
  easy: boolean
  basket: number
}>()
defineEmits<{ finish: []; toggleBig: [] }>()
</script>
<template>
  <div class="hud">
    <b>⭐ {{ score }} 分</b><b v-if="timed" :class="{ rush: seconds <= 10 }">{{ seconds }} 秒</b
    ><button v-else-if="!mission && state === 'playing'" @click="$emit('finish')">收获结算</button
    ><b v-else-if="!mission">最高 {{ allTime }}</b>
  </div>
  <div v-if="mission && restored && state === 'ready'" class="guide">已接上进度，继续切吧</div>
  <div class="guide" v-else-if="!mission && state === 'ready'">
    <strong>{{
      gesture ? (connected ? '挥手切开西瓜' : '正在准备手势识别…') : '划过西瓜，开始吧！'
    }}</strong>
    <small>{{
      gesture ? '张开手掌挥动，握拳停下 · 画面仅在本机处理' : notice || '一笔切中多个，连切加分'
    }}</small>
  </div>
  <div class="tutor" v-if="!mission && showHint && state === 'ready' && !gesture" aria-hidden="true">
    <i>👆</i>
  </div>
  <div class="opts" v-if="!mission && state === 'ready'">
    <button :aria-pressed="big" @click="$emit('toggleBig')">大水果：{{ big ? '开' : '关' }}</button>
  </div>
  <div class="power" v-else-if="state === 'playing'">
    <small v-if="waveName">{{ waveName }}</small>{{ power || notice }}
  </div>
  <div class="basket" v-if="easy && state === 'playing'" :key="basket" :class="{ wobble: basket }">
    🧺
  </div>
</template>
<style scoped>
.hud,
.guide,
.power {
  position: absolute;
  pointer-events: none;
}
.hud {
  top: 3%;
  width: 100%;
  display: flex;
  justify-content: space-between;
  padding: 0 3%;
  font-size: clamp(15px, 3.5vmin, 32px);
}
.hud b,
.hud button,
.guide,
.opts button {
  background: #fffef1ef;
  box-shadow: 0 4px #20604d26;
  padding: 0.35em 0.9em;
  border-radius: 24px;
}
.hud button {
  pointer-events: auto;
}
.guide,
.power {
  left: 50%;
  transform: translateX(-50%);
  top: 69%;
  text-align: center;
  white-space: nowrap;
}
.power {
  top: 12%;
  color: #983573;
}
.guide {
  font-size: clamp(17px, 3.7vmin, 32px);
  color: #12644e;
}
small {
  display: block;
  font-size: 0.65em;
}
.rush {
  color: #c42a11;
}
.tutor {
  position: absolute;
  top: 44%;
  left: 0;
  width: 100%;
  pointer-events: none;
}
.tutor i {
  position: absolute;
  font-style: normal;
  font-size: clamp(32px, 7vmin, 64px);
  animation: swipe 1.8s ease-in-out infinite;
}
@keyframes swipe {
  from {
    left: 30%;
    opacity: 0;
  }
  15% {
    opacity: 1;
  }
  80% {
    opacity: 1;
  }
  to {
    left: 66%;
    opacity: 0;
  }
}
.opts {
  position: absolute;
  left: 2%;
  bottom: 2%;
  font-size: clamp(12px, 2vmin, 18px);
}
.opts button {
  min-height: 38px;
}
.opts [aria-pressed='true'] {
  background: #207859;
  color: white;
}
.basket {
  position: absolute;
  left: 50%;
  bottom: 1%;
  font-size: clamp(28px, 6vmin, 52px);
  transform: translateX(-50%);
  pointer-events: none;
}
.basket.wobble {
  animation: wobble 0.5s;
}
@keyframes wobble {
  20% {
    transform: translateX(-50%) rotate(-14deg);
  }
  50% {
    transform: translateX(-50%) rotate(12deg);
  }
  80% {
    transform: translateX(-50%) rotate(-6deg);
  }
}
@media (max-height: 520px) {
  .guide {
    top: 65%;
  }
}
</style>
