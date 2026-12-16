<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{
  value: number
  rolling: boolean
  active: boolean
  color: string
  nudge?: boolean
}>()
const emit = defineEmits<{ roll: [] }>()

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
}
const dots = computed(() => PIPS[props.value] || PIPS[6])
</script>

<template>
  <button
    type="button"
    class="space-dice"
    :class="{ rolling, active, nudge }"
    :disabled="!active || rolling"
    :style="{ '--accent': color }"
    aria-label="掷骰子"
    @click="emit('roll')"
  >
    <span class="halo" aria-hidden="true" />
    <svg viewBox="0 0 100 100" class="cube" aria-hidden="true">
      <defs>
        <linearGradient id="diceFace" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="100%" stop-color="#e5ecff" />
        </linearGradient>
      </defs>
      <rect
        x="6"
        y="6"
        width="88"
        height="88"
        rx="22"
        fill="url(#diceFace)"
        stroke="#cbd7ff"
        stroke-width="4"
      />
      <circle
        v-for="([x, y], i) in dots"
        :key="i"
        :cx="x"
        :cy="y"
        :r="value === 1 ? 13 : 9.5"
        :fill="value === 1 || value === 4 ? '#ff5470' : '#253263'"
      />
    </svg>
  </button>
</template>

<style scoped>
.space-dice {
  position: relative;
  width: 96px;
  height: 96px;
  padding: 0;
  border: 0;
  border-radius: 26px;
  background: transparent;
  cursor: pointer;
  touch-action: manipulation;
  display: grid;
  place-items: center;
  transition:
    transform 0.16s ease,
    opacity 0.2s ease;
}
.space-dice:disabled {
  cursor: default;
  opacity: 0.72;
}
.space-dice.active:not(:disabled) {
  opacity: 1;
}
.space-dice.active:not(:disabled):active {
  transform: scale(0.92);
}
.halo {
  position: absolute;
  inset: -10px;
  border-radius: 34px;
  background: radial-gradient(circle, var(--accent, #ffd147) 0%, transparent 72%);
  opacity: 0;
  pointer-events: none;
}
.space-dice.active .halo {
  opacity: 0.75;
  animation: pulse 1.3s ease-in-out infinite;
}
.space-dice.nudge .cube {
  animation: nudge 0.75s ease-in-out infinite;
}
.cube {
  width: 88px;
  height: 88px;
  filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.45));
  transition: transform 0.2s cubic-bezier(0.2, 1.3, 0.4, 1);
}
.space-dice.rolling .cube {
  animation: spin 0.26s linear infinite;
}
@keyframes spin {
  0% {
    transform: rotate(0deg) scale(1.06);
  }
  50% {
    transform: rotate(180deg) scale(0.94);
  }
  100% {
    transform: rotate(360deg) scale(1.06);
  }
}
@keyframes pulse {
  0%,
  100% {
    transform: scale(0.96);
    opacity: 0.45;
  }
  50% {
    transform: scale(1.1);
    opacity: 0.9;
  }
}
@keyframes nudge {
  0%,
  100% {
    transform: translateY(0) rotate(0deg);
  }
  25% {
    transform: translateY(-6px) rotate(-7deg);
  }
  75% {
    transform: translateY(-6px) rotate(7deg);
  }
}
.space-dice:not(.rolling) .cube {
  animation: land 0.32s ease-out;
}
@keyframes land {
  35% {
    transform: translateY(4px) scale(1.08, 0.92);
  }
  65% {
    transform: translateY(-5px);
  }
}
</style>
