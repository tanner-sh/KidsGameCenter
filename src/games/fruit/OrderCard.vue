<script setup lang="ts">
import { computed } from 'vue'
import { icons, menus, wanted, type Task } from './missions'
const props = defineProps<{ task: Task; help: boolean }>()
const layers = computed(() =>
  props.task.targets
    .filter((_, i) => props.task.done[i])
    .map(
      (n) =>
        ['#fa5861', '#ff9f31', '#e14339', '#98be40', '#ffc842', '#fd7899', '#ffb281', '#fffcdf'][n] ||
        '#a183ea',
    ),
)
const next = computed(() => wanted(props.task))
</script>
<template>
  <div class="ticket" aria-live="polite">
    <div class="cup">
      <i
        v-for="(color, i) in layers"
        :key="i"
        :style="{ backgroundColor: color, height: 100 / task.targets.length + '%' }"
      />
    </div>
    <div>
      <strong>{{
        task.mode === 'duo'
          ? '左边切西瓜 · 右边切橙子'
          : next.length === 2
            ? '一刀切中两个！'
            : task.mode === 'training'
              ? '先切苹果，再练连切'
              : '🐰 ' + menus[task.recipe].name
      }}</strong>
      <div class="order">
        <span
          v-for="(n, i) in task.targets"
          :key="i"
          :class="{ active: next.includes(i), done: task.done[i] }"
          >{{ icons[n] }}<b v-if="task.done[i]">✓</b></span
        >
      </div>
    </div>
    <small v-if="help">跟着光圈划</small>
  </div>
</template>
<style scoped>
.ticket {
  position: absolute;
  top: 11%;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  color: #15513f;
  background: #fffcecf5;
  border-radius: 22px;
  padding: 8px 16px;
  box-shadow: 0 5px #16584c2e;
  pointer-events: none;
  white-space: nowrap;
  font-size: clamp(13px, 2vmin, 18px);
}
.order {
  display: flex;
  gap: 7px;
  justify-content: center;
  margin-top: 5px;
}
.order span {
  position: relative;
  font-size: 25px;
  border: 2px solid transparent;
  opacity: 0.5;
  padding: 1px;
  border-radius: 12px;
}
.order .active,
.order .done {
  opacity: 1;
}
.order .active {
  background: #ffefaf;
  border-color: #ffad39;
}
.order b {
  position: absolute;
  bottom: 0;
  right: -4px;
  background: #0c985c;
  border-radius: 50%;
  color: white;
  font-size: 14px;
  padding: 1px 4px;
}
.cup {
  width: 35px;
  height: 52px;
  background: #def4fe;
  border: 3px solid #387b8b;
  overflow: hidden;
  border-radius: 5px 5px 12px 12px;
  display: flex;
  flex-direction: column-reverse;
  transform: rotate(-5deg);
}
.cup i {
  width: 100%;
  background-image: linear-gradient(90deg, #ffffff66, transparent);
  animation: fill 0.3s;
  transform-origin: bottom;
}
@keyframes fill {
  from {
    transform: scaleY(0);
  }
}
@media (max-height: 520px) {
  .ticket {
    top: 3%;
    padding: 4px 10px;
    scale: 0.85;
    transform-origin: top left;
  }
  .order span {
    font-size: 18px;
  }
}
@media (max-width: 480px) {
  .ticket {
    top: 14%;
  }
  .ticket small {
    display: none;
  }
}
</style>
