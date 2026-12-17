<script setup lang="ts">
import { computed } from 'vue'
import { useGame } from '../../sdk'
import type { FishMode } from './engine'
import { modeMeta } from './modes'
import { SPECIES } from './species'
const game = useGame()
defineProps<{
  mode: FishMode
  discoveredCount: number
  dexMap: Record<string, number>
  score: number
  isNewRecord: boolean
  maxCombo: number
  missionsDone: number
  caught: number
}>()
const showMenu = defineModel<boolean>('showMenu', { required: true })
const showDex = defineModel<boolean>('showDex', { required: true })
const showResult = defineModel<boolean>('showResult', { required: true })
const emit = defineEmits<{ switch: [mode: FishMode]; restart: [] }>()
const availableModes = computed<FishMode[]>(() =>
  game.competition ? ['free', 'mission', 'timed'] : ['free', 'mission'],
)
function changeMode() {
  showResult.value = false
  showMenu.value = true
}
</script>
<template>
  <!-- Mode Switch Modal -->
  <div v-if="showMenu" class="overlay" @click.self="showMenu = false">
    <div class="modal">
      <h3>选择海洋玩法</h3>
      <div class="mode-list">
        <button
          v-for="m in availableModes"
          :key="m"
          class="mode-card"
          :class="{ active: mode === m }"
          @click="emit('switch', m)"
        >
          <span class="mode-icon">{{ modeMeta[m].icon }}</span>
          <div>
            <strong>{{ modeMeta[m].label }}</strong>
            <p>{{ modeMeta[m].desc }}</p>
          </div>
        </button>
      </div>
      <button class="close-btn" @click="showMenu = false">继续玩</button>
    </div>
  </div>

  <!-- Ocean Encyclopedia Modal -->
  <div v-if="showDex" class="overlay" @click.self="showDex = false">
    <div class="modal dex-modal">
      <h3>📖 海洋图鉴（已认识 {{ discoveredCount }}/{{ SPECIES.length }}）</h3>
      <div class="dex-grid">
        <div
          v-for="sp in SPECIES"
          :key="sp.id"
          class="dex-item"
          :class="{ found: (dexMap[sp.id] || 0) > 0 }"
        >
          <div class="dex-head">
            <span class="dex-emoji">{{ (dexMap[sp.id] || 0) > 0 ? sp.emoji : '❓' }}</span>
            <div>
              <strong>{{ (dexMap[sp.id] || 0) > 0 ? sp.name : '神秘小鱼' }}</strong>
              <small v-if="(dexMap[sp.id] || 0) > 0"
                >已捉 {{ dexMap[sp.id] }} 次 · {{ sp.points }}⭐</small
              >
              <small v-else>快去海底发现它吧</small>
            </div>
          </div>
          <p v-if="(dexMap[sp.id] || 0) > 0" class="dex-fact">{{ sp.fact }}</p>
        </div>
      </div>
      <button class="close-btn" @click="showDex = false">返回海洋</button>
    </div>
  </div>

  <!-- Round Result Modal -->
  <div v-if="showResult" class="overlay">
    <div class="modal result-modal">
      <div class="result-emoji">{{ isNewRecord ? '🏆' : '🎉' }}</div>
      <h3>{{ isNewRecord ? '打破新纪录啦！' : '大丰收啦！' }}</h3>
      <div class="result-stats">
        <div>
          <span>获得星星</span>
          <strong>⭐ {{ score }}</strong>
        </div>
        <div>
          <span>捉到小鱼</span>
          <strong>🐟 {{ caught }}</strong>
        </div>
        <div>
          <span>最高连击</span>
          <strong>🔥 {{ maxCombo }}</strong>
        </div>
        <div v-if="missionsDone > 0">
          <span>完成任务</span>
          <strong>🧭 {{ missionsDone }}</strong>
        </div>
      </div>
      <div class="result-actions">
        <button class="primary-btn" @click="emit('restart')">再来一局</button>
        <button class="close-btn" @click="changeMode">换个模式</button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(3, 20, 42, 0.72);
  backdrop-filter: blur(6px);
}
.modal {
  width: min(460px, 100%);
  max-height: 84vh;
  overflow-y: auto;
  padding: 22px;
  border-radius: 26px;
  background: linear-gradient(160deg, #0c4a6e, #082f49);
  border: 3px solid rgba(125, 211, 252, 0.65);
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.modal h3 {
  margin: 0;
  text-align: center;
  font-size: 22px;
  color: #fde047;
}
.mode-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.mode-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 18px;
  border: 2px solid rgba(125, 211, 252, 0.35);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  text-align: left;
  cursor: pointer;
}
.mode-card.active {
  border-color: #fde047;
  background: rgba(56, 189, 248, 0.22);
}
.mode-icon {
  font-size: 28px;
}
.mode-card p {
  margin: 2px 0 0;
  font-size: 13px;
  opacity: 0.85;
}
.dex-modal {
  width: min(640px, 100%);
}
.dex-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}
.dex-item {
  padding: 10px 12px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(125, 211, 252, 0.25);
  opacity: 0.68;
}
.dex-item.found {
  opacity: 1;
  background: rgba(14, 165, 233, 0.18);
  border-color: rgba(125, 211, 252, 0.65);
}
.dex-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dex-emoji {
  font-size: 28px;
}
.dex-head small {
  display: block;
  font-size: 12px;
  color: #bae6fd;
}
.dex-fact {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.4;
  color: #e0f2fe;
}
.result-modal {
  text-align: center;
}
.result-emoji {
  font-size: 52px;
}
.result-stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.result-stats > div {
  padding: 10px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.result-stats span {
  font-size: 12px;
  opacity: 0.8;
}
.result-stats strong {
  font-size: 20px;
  color: #fde047;
}
.result-actions {
  display: flex;
  gap: 10px;
}
.primary-btn,
.close-btn {
  flex: 1;
  padding: 12px 16px;
  border-radius: 16px;
  border: 0;
  font-weight: 900;
  font-size: 16px;
  cursor: pointer;
}
.primary-btn {
  background: linear-gradient(135deg, #facc15, #f97316);
  color: #1e293b;
}
.close-btn {
  background: rgba(255, 255, 255, 0.16);
  color: #f8fafc;
}
</style>
