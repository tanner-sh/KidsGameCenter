<script setup lang="ts">
defineProps<{ type: number; cut?: boolean }>()
const skin = ['#51bd66', '#ff5855', '#ffad25', '#9970df']
const flesh = ['#ff5361', '#fff1be', '#ffb326', '#ffc158']
</script>
<template>
  <g stroke-linecap="round">
    <template v-if="cut">
      <path d="M-48 0a48 48 0 0 1 96 0Z" :fill="skin[type]" stroke="#fff" stroke-width="3" />
      <path d="M-40 -4a40 36 0 0 1 80 0Z" :fill="flesh[type]" stroke="#fff7ce" stroke-width="5" />
      <g v-if="type === 2" stroke="#fff6d2" stroke-width="3">
        <path d="M0 -4L-26 -31M0 -4V-40M0 -4L26 -31" />
      </g>
      <ellipse v-else-if="type === 3" cy="-6" rx="12" ry="15" fill="#ae563a" />
      <g v-else fill="#692d32">
        <ellipse
          v-for="n in 4"
          :key="n"
          rx="2.6"
          ry="5"
          cy="-23"
          :transform="'rotate(' + (n * 36 - 90) + ')'"
        />
      </g>
    </template>
    <template v-else>
      <circle r="47" cy="2" :fill="skin[type]" stroke="#fff" stroke-width="4" />
      <g v-if="type === 0" fill="none" stroke="#15885e" stroke-width="7">
        <path d="M-12 -40Q-48 0 -14 43M12 -40Q48 0 14 43M0 -41V44" />
      </g>
      <path v-if="type === 3" d="M-3 -41Q27 -16 9 18" fill="none" stroke="#724ab5" stroke-width="5" />
      <path d="M-44 8Q-12 62 44 0A44 44 0 0 1 -44 8" fill="#802045" opacity=".2" />
      <g v-if="type !== 0">
        <path d="M0 -36Q1 -50 -9 -55" fill="none" stroke="#874a29" stroke-width="6" />
        <path d="M-1 -41Q8 -67 36 -55Q26 -33 -1 -41" fill="#86d83d" stroke="#298a52" stroke-width="3" />
      </g>
      <path d="M-32 -11Q-30 -21 -20 -26" fill="none" stroke="#fff" stroke-width="8" opacity=".75" />
      <circle cx="-35" cy="1" r="3.5" fill="#fff" opacity=".7" />
      <g v-if="type === 2" fill="#e58118"
        ><circle v-for="i in 5" :key="i" :cx="16 + i * 3" :cy="8 - (i % 3) * 6" r="1.7"
      /></g>
    </template>
  </g>
</template>
