<script setup lang="ts">
defineProps<{ driver: number }>()
</script>
<template>
  <svg viewBox="0 0 86 74" aria-hidden="true" class="kart-badge">
    <g stroke="#543628" stroke-width="2.7" stroke-linejoin="round">
      <path
        v-if="driver === 2"
        d="M16 58L4 49 10 41 2 28 16 29 11 15 27 18 24 5 40 13 51 3 56 15 71 9 68 24 82 22 76 37 84 47 69 57Z"
        fill="#99562d"
      />
      <g v-for="s in [-1, 1]" :key="s" :transform="'translate(43 0) scale(' + s + ' 1)'">
        <g v-if="driver === 1">
          <ellipse cx="15" cy="23" rx="10.6" ry="22" transform="rotate(17 15 23)" fill="#fffbea" />
          <ellipse
            cx="15"
            cy="22"
            rx="5"
            ry="15"
            transform="rotate(17 15 22)"
            fill="#ffa39c"
            stroke="none"
          />
        </g>
        <g v-if="!driver">
          <path d="M32 36Q42 -6 25 6L8 21Z" fill="#ea7927" />
          <path d="M30 28Q37 4 25 13L17 21Z" stroke="none" fill="#ffc1a9" />
        </g>
      </g>
      <path
        d="M43 17C6 16 4 43 11 57C19 75 68 75 75 57C82 43 78 16 43 17Z"
        :fill="['#ef842b', '#fff9e9', '#ffd699'][driver]"
      />
      <g v-if="driver !== 2">
        <path d="M10 38Q11 11 43 11T76 38Q45 32 10 38Z" :fill="driver ? '#2a77c4' : '#058876'" />
        <rect x="8" y="28" width="70" height="8" rx="4" fill="#ffa933" />
        <rect
          v-for="x in [20, 46]"
          :key="x"
          :x="x"
          y="20"
          width="20"
          height="13"
          rx="6"
          fill="#8ce3f5"
        />
        <path d="M28 24L32 24 M54 24L58 24" stroke="#fffceb" stroke-linecap="round" />
      </g>
    </g>
    <ellipse v-if="!driver" cx="43" cy="59" rx="23" ry="10" fill="#fff1c4" />
    <g v-for="x in [27, 59]" :key="x">
      <ellipse :cx="x" cy="47" rx="4.3" ry="5.6" fill="#412529" />
      <circle :cx="x - 1" cy="45" r="1.7" fill="white" />
      <ellipse :cx="x" cy="56" rx="5.6" ry="3" fill="#ff9180" />
    </g>
    <ellipse cx="43" cy="52" rx="4.6" ry="3.6" fill="#48212a" />
    <path
      d="M37 58Q43 63 49 58"
      fill="none"
      stroke="#66322b"
      stroke-linecap="round"
      stroke-width="2.5"
    />
  </svg>
</template>
