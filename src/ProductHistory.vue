<script setup lang="ts">
import { computed } from 'vue'
import type { Product } from './updates/protocol'

const props = defineProps<{ local?: Product; remote?: Product }>()
// Include unpublished-on-this-device entries, keeping local history visible during a rollback.
const entries = computed(() => {
  const installed = props.local?.history ?? []
  const extra = (props.remote?.history ?? []).filter(
    (h) => !installed.some((item) => h.version === item.version),
  )
  return [...extra, ...installed]
})
</script>

<template>
  <details class="history">
    <summary>{{ local?.name ?? remote?.name }}更新记录</summary>
    <section v-for="item in entries" :key="item.version">
      <b>v{{ item.version }}</b>
      <time :datetime="item.date">{{ item.date }}</time>
      <small v-if="item.version === local?.version">本机</small>
      <small v-else-if="item.version === remote?.version">服务器</small>
      <ul>
        <li v-for="(note, index) in item.notes" :key="index">{{ note }}</li>
      </ul>
    </section>
  </details>
</template>

<style scoped>
.history {
  color: #16634f;
  font-size: 14px;
}
.history section {
  border-left: 3px solid #a4d6c4;
  color: #294b3f;
  padding-left: 12px;
  margin: 4px 0 16px;
}
time,
small {
  color: #4c695e;
  margin-left: 10px;
  font-variant-numeric: tabular-nums;
}
ul {
  padding-left: 18px;
  margin: 6px 0;
}
li + li {
  margin-top: 4px;
}
</style>
