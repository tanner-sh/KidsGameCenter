<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ kind: string; wink?: boolean }>()
const color = computed(
  () =>
    ({
      fox: '#ff9338',
      bear: '#b97245',
      cat: '#ffbd50',
      bunny: '#fffaf4',
      panda: '#fffcf5',
      frog: '#96d95e',
      mole: '#a46548',
      chick: '#ffdb41',
      pig: '#ffb9bc',
    })[props.kind] || '#ffaf43',
)
</script>
<template>
  <svg viewBox="0 0 120 116" fill="#583329" xmlns="http://www.w3.org/2000/svg">
    <g stroke="#653a2b" stroke-width="4" stroke-linejoin="round" :fill="color">
      <g v-for="s in [-1, 1]" :key="s" :transform="'translate(60 0) scale(' + s + ' 1)'">
        <template v-if="kind === 'fox' || kind === 'cat'">
          <path d="M12 38Q40 5 47 11Q54 17 47 62" />
          <path d="M25 37L42 21 40 48" stroke="none" fill="#ffcfab" />
        </template>
        <template v-else-if="kind === 'bunny'">
          <ellipse cx="21" cy="33" rx="13" ry="30" transform="rotate(-12 21 33)" />
          <ellipse
            cx="21"
            cy="33"
            rx="6"
            ry="21"
            transform="rotate(-12 21 33)"
            fill="#ffb9bd"
            stroke="none"
          />
        </template>
        <template v-else-if="kind !== 'chick'">
          <circle cx="35" cy="39" r="16" :fill="kind === 'panda' ? '#493b39' : color" />
          <circle v-if="kind !== 'panda'" cx="35" cy="39" r="8" stroke="none" fill="#ffae94" />
        </template>
      </g>
      <path v-if="kind === 'chick'" d="M55 35Q28 6 55 17Q74 0 69 29" />
      <path d="M9 74C9 44 30 28 60 28S111 44 111 74C111 99 87 108 60 108S9 99 9 74Z" />
    </g>
    <path
      v-if="kind === 'fox'"
      d="M11 70Q35 59 60 84Q85 59 109 70Q112 106 60 106Q8 106 11 70"
      fill="#fff6dd"
    />
    <path
      v-if="kind === 'cat'"
      d="M46 32l3 9m11-10v11m13-10l-3 9"
      stroke="#e18c31"
      stroke-width="6"
      stroke-linecap="round"
    />
    <ellipse v-if="['bear', 'mole'].includes(kind)" cx="60" cy="84" rx="24" ry="18" fill="#ffdbac" />
    <path
      d="M24 49Q30 41 39 39"
      fill="none"
      stroke="#fff"
      opacity=".58"
      stroke-width="5"
      stroke-linecap="round"
    />
    <g v-for="x in [38, 82]" :key="x">
      <ellipse v-if="kind === 'panda'" :cx="x" cy="65" rx="14" ry="16" fill="#493b39" />
      <ellipse :cx="x === 38 ? 27 : 93" cy="80" rx="9" ry="5.5" fill="#ff8986" opacity=".8" />
      <path
        v-if="wink && x === 82"
        d="M88 60L77 65 88 69"
        fill="none"
        stroke="#522c26"
        stroke-width="4"
        stroke-linecap="round"
      />
      <g v-else>
        <ellipse :cx="x" cy="65" rx="6.6" ry="8.4" fill="#402922" />
        <circle :cx="x - 2" cy="62" r="2.6" fill="white" />
      </g>
    </g>
    <path
      d="M51 83Q60 87 69 83Q68 95 60 95Q52 95 51 83"
      fill="#ff8076"
      stroke="#582d23"
      stroke-width="3.5"
      stroke-linejoin="round"
    />
    <path
      v-if="kind === 'chick'"
      d="M49 77Q60 63 71 77L60 84Z"
      fill="#ff8e29"
      stroke="#9b5021"
      stroke-width="3"
    />
    <path v-else-if="kind !== 'frog'" d="M54 74Q60 71 66 74Q69 78 60 81Q51 78 54 74" />
  </svg>
</template>
