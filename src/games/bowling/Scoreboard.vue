<script setup lang="ts">
export interface FrameView {
  index: number
  rolls: number[]
  symbols: string[]
  score: number | null
  cumulative: number | null
  complete: boolean
  isStrike: boolean
  isSpare: boolean
}

defineProps<{
  frames: FrameView[]
  activeIndex: number
  total: number
  done: boolean
}>()
</script>

<template>
  <div class="sb-wrap" role="region" aria-label="保龄球计分板">
    <div class="sb-frames" :class="{ compact: frames.length > 5 }">
      <div
        v-for="f in frames"
        :key="f.index"
        class="sb-cell"
        :class="{
          active: !done && f.index === activeIndex,
          strike: f.isStrike,
          spare: f.isSpare,
        }"
      >
        <div class="sb-head">{{ f.index + 1 }}</div>
        <div class="sb-rolls" :class="{ triple: f.symbols.length === 3 }">
          <span
            v-for="(sym, i) in f.symbols"
            :key="i"
            class="sb-sym"
            :class="{
              x: sym === 'X',
              slash: sym === '/',
              miss: sym === '-',
            }"
          >
            {{ sym || '·' }}
          </span>
        </div>
        <div class="sb-cum">{{ f.cumulative !== null ? f.cumulative : '' }}</div>
      </div>
    </div>
    <div class="sb-total" aria-label="当前总分">
      <small>总分</small>
      <strong>{{ total }}</strong>
    </div>
  </div>
</template>

<style scoped>
.sb-wrap {
  display: flex;
  align-items: stretch;
  gap: 8px;
  width: min(100%, 780px);
  padding: 6px 8px;
  border-radius: 18px;
  background: rgba(9, 14, 40, 0.84);
  border: 1.5px solid rgba(56, 245, 255, 0.35);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(8px);
}
.sb-frames {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
}
.sb-frames.compact {
  grid-template-columns: repeat(10, minmax(0, 1fr));
}
.sb-cell {
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(145, 175, 255, 0.16);
  overflow: hidden;
  text-align: center;
  min-width: 0;
}
.sb-cell.active {
  border-color: #38f5ff;
  background: rgba(56, 245, 255, 0.14);
  box-shadow: 0 0 12px rgba(56, 245, 255, 0.35);
}
.sb-cell.strike {
  border-color: rgba(255, 215, 74, 0.6);
}
.sb-cell.spare {
  border-color: rgba(255, 82, 229, 0.55);
}
.sb-head {
  font-size: 10px;
  font-weight: 800;
  color: #9bb4ff;
  background: rgba(0, 0, 0, 0.25);
  line-height: 16px;
}
.sb-rolls {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  font-size: clamp(11px, 1.8vmin, 14px);
  font-weight: 900;
  line-height: 20px;
  border-bottom: 1px solid rgba(145, 175, 255, 0.12);
}
.sb-rolls.triple {
  grid-template-columns: repeat(3, 1fr);
}
.sb-sym {
  color: #e7f0ff;
}
.sb-sym.x {
  color: #ffe066;
  text-shadow: 0 0 8px rgba(255, 224, 102, 0.65);
}
.sb-sym.slash {
  color: #ff6cf0;
}
.sb-sym.miss {
  color: #6d7cb0;
}
.sb-cum {
  font-size: clamp(11px, 1.9vmin, 15px);
  font-weight: 900;
  color: #ffffff;
  min-height: 20px;
  line-height: 20px;
}
.sb-total {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 56px;
  padding: 4px 10px;
  border-radius: 12px;
  background: linear-gradient(155deg, rgba(56, 245, 255, 0.22), rgba(255, 70, 235, 0.22));
  border: 1.5px solid rgba(56, 245, 255, 0.55);
}
.sb-total small {
  font-size: 10px;
  font-weight: 800;
  color: #b7efff;
}
.sb-total strong {
  font-size: clamp(18px, 3vmin, 24px);
  line-height: 1.1;
  color: #ffe066;
  font-weight: 1000;
}

@media (max-width: 560px) {
  .sb-frames.compact {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}
</style>
