<script setup lang="ts">
import { volumes, setVolume } from '../../sdk/audio'
import { unlockedTrails, nextUnlock } from './trail'
defineProps<{
  mission?: string
  scene: string
  mixed: boolean
  maxSwipe: number
  record: boolean
  score: number
  count: number
  peak: number
  gesture: boolean
  best: number
  total: number
  skin: string
}>()
defineEmits<{ scene: []; choose: [name: string]; home: []; again: [] }>()
function vol(kind: 'sfx' | 'voice' | 'music', e: Event) {
  setVolume(kind, +(e.target as HTMLInputElement).value)
}
</script>
<template>
  <div class="veil">
    <div class="panel mini">
      <h2 v-if="mission">
        <span class="bunny">{{ mission === 'training' ? '🏅' : '🐰🥤' }}</span>
        {{ mission === 'training' ? '学会连切啦！' : '做好啦！' }}
      </h2>
      <h2 v-else>{{ record ? '新纪录！' : '丰收啦！' }}</h2>
      <strong>⭐ {{ score }} 分</strong>
      <p>切开 {{ count }} 个 · 最高 {{ peak }} 连切 · 最佳一刀 {{ maxSwipe }} 个</p>
      <p>{{ mission ? '任务' : mixed ? '混合' : gesture ? '隔空' : '触屏' }}纪录 {{ best }} 分</p>
      <button v-if="total >= 30" class="secondary" @click="$emit('scene')">
        切换到{{ scene === 'dusk' ? '晴天' : '晚霞' }}果园
      </button>
      <small v-else>再切 {{ 30 - total }} 个解锁晚霞果园</small>
      <p>选择光轨 · 累计 {{ total }} 个</p>
      <div class="skins">
        <button
          v-for="s in unlockedTrails(total)"
          :key="s"
          :aria-pressed="skin === s"
          @click="$emit('choose', s)"
        >
          {{ s }}
        </button>
      </div>
      <small v-if="nextUnlock(total)">再切 {{ nextUnlock(total)! - total }} 个解锁新光轨</small>
      <div class="vols">
        <label
          >音效<input
            type="range"
            min="0"
            max="1"
            step="0.1"
            :value="volumes.sfx"
            @input="vol('sfx', $event)"
        /></label>
        <label
          >语音<input
            type="range"
            min="0"
            max="1"
            step="0.1"
            :value="volumes.voice"
            @input="vol('voice', $event)"
        /></label>
        <label
          >音乐<input
            type="range"
            min="0"
            max="1"
            step="0.1"
            :value="volumes.music"
            @input="vol('music', $event)"
        /></label>
      </div>
      <div class="actions">
        <button class="secondary" @click="$emit('home')">
          {{ mission ? '回大厅' : '回首页' }}</button><button class="primary" @click="$emit('again')">
          再玩一局
        </button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.bunny {
  display: inline-block;
  animation: sip 0.65s 2 alternate;
}
@keyframes sip {
  to {
    transform: rotate(-15deg) scale(1.15);
  }
}
small {
  display: block;
  font-size: 0.65em;
}
.panel strong {
  font-size: 2em;
}
.skins {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}
.skins button {
  background: #fffef1ef;
  box-shadow: 0 4px #20604d26;
  padding: 0.35em 0.9em;
  border-radius: 24px;
}
.skins [aria-pressed='true'] {
  background: #207859;
  color: white;
}
.vols {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
  font-size: 0.8em;
}
.vols input {
  width: 70px;
  vertical-align: middle;
}
</style>
