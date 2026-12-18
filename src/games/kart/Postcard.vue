<script setup lang="ts">
import type { TrackId } from './track'
defineProps<{ track: TrackId }>()
</script>
<template>
  <svg
    class="kart-postcard"
    viewBox="0 0 180 100"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <rect
      width="180"
      height="100"
      :fill="track === 'grove' ? '#48407c' : track === 'bay' ? '#81dafa' : '#a3e2eb'"
    />
    <circle cx="144" cy="21" r="14" :fill="track === 'grove' ? '#fff8bb' : '#fffbc9'" />
    <path
      d="M0 55L35 14 73 54 106 27 169 62 180 46V100H0Z"
      :fill="track === 'grove' ? '#7069a5' : '#58adb0'"
    />
    <g v-if="track === 'sky'">
      <rect width="180" height="100" fill="#62bcf5" />
      <circle cx="142" cy="23" r="15" fill="#ffe67c" />
      <path
        fill="#fffaf2"
        d="M0 64Q10 42 27 49Q47 32 60 58Q77 49 83 72Q93 64 106 72Q116 52 132 53Q147 32 163 54Q175 46 180 54V100H0Z"
      />
      <path d="M-9 97 Q39 70 91 73T161 59" fill="none" stroke="#df5470" stroke-width="28" />
      <path d="M-9 97 Q39 70 91 73T161 59" fill="none" stroke="#ffd977" stroke-width="21" />
      <g
        v-for="(x, i) in [50, 108]"
        :key="x"
        :transform="'translate(' + x + ' ' + (i ? 30 : 9) + ') scale(' + (i ? 0.57 : 1) + ')'"
      >
        <path fill="#90503d" d="M-6 44 H6 L5 52H-5Z" />
        <path :fill="i ? '#8b59c4' : '#f54a62'" d="M-6 42C-38 5 -10 -2 0 -2C10 -2 38 5 6 42Z" />
        <path fill="#fff7b7" d="M-3 42Q-17 -1 0 -2Q17 -1 3 42Z" />
        <path d="M-20 14H20L19 21H-19Z" fill="#fdb948" />
      </g>
    </g>
    <g v-else-if="track === 'bay'">
      <path fill="#159cbf" d="M0 52H180V100H0Z" />
      <path fill="#38d9d3" d="M0 72Q52 83 85 67T180 69V100H0Z" />
      <path fill="#f4bc7c" d="M0 100Q55 71 119 62L134 62Q85 75 83 100Z" />
      <path d="M88 30Q100 40 119 31M88 32Q102 43 111 44" fill="none" stroke="#ff9732" stroke-width="3" />
      <path
        fill="#2669b5"
        d="M20 31C15 7 56 6 75 27Q80 20 91 22Q90 28 84 30L90 35Q76 42 71 34Q39 63 20 31"
      />
      <path fill="#fff1bd" d="M20 31Q36 41 68 34Q35 60 20 31" />
      <circle cx="32" cy="27" r="3" fill="#172e46" />
      <path fill="#fcb46f" d="M105 62Q124 47 141 53T180 54V65Z" />
      <path fill="#fc5442" d="M124 56L129 18H142L147 56ZM123 18L136 7L148 18Z" />
      <path fill="#fffbe5" d="M126 40L127 33H144L145 40ZM129 20H142V26H129Z" />
      <path d="M91 52L102 35V52Z" fill="#fff" />
      <path d="M87 54H108L103 59H92Z" fill="#f46446" />
    </g>
    <g v-else-if="track === 'valley'">
      <path d="M0 64Q71 25 180 64V100H0Z" fill="#87c257" />
      <path d="M67 61Q122 70 133 100H62Q121 77 60 61" fill="#40bbb8" />
      <path d="M17 100Q41 76 75 72T137 62H150Q142 75 99 81T85 100Z" fill="#ffcd88" />
      <path fill="#ffe7a8" d="M33 36H77V67H33Z" />
      <path d="M23 38L53 14 87 38Z" fill="#da5b28" />
      <g stroke="#82482b" fill="none" stroke-width="4">
        <circle cx="67" cy="54" r="19" />
        <path d="M67 35V73M48 54H86M53 40L81 68M53 68L81 40" />
      </g>
      <g
        v-for="(x, i) of [4, 17, 117, 160, 178]"
        :key="x"
        :transform="'translate(' + x + ' ' + (i % 2 ? 64 : 70) + ')'"
      >
        <path d="M0-47L-17 0H17Z" fill="#146652" />
        <path d="M0-47L-13-17H13Z" fill="#31a562" />
      </g>
      <g v-for="x of [10, 26, 145, 159, 171]" :key="x">
        <circle :cx="x" :cy="78 + (x % 13)" r="5" fill="#fffacf" />
        <circle :cx="x" :cy="78 + (x % 13)" r="2" fill="#ffa126" />
      </g>
    </g>
    <g v-else>
      <path d="M0 55Q58 74 95 47T180 53V100H0Z" fill="#204d66" />
      <path d="M125 52Q16 70 119 100H56Q18 68 121 52Z" fill="#c891af" />
      <path d="M33 29H49V85H33Z" fill="#923a50" />
      <circle cx="41" cy="27" r="35" fill="#225977" />
      <circle cx="71" cy="21" r="17" fill="#348380" />
      <path d="M19 35H60V62H19Z" fill="#a94953" />
      <path d="M12 36L37 12L68 36Z" fill="#ff8343" />
      <path d="M25 42H35V53H25ZM43 42H54V53H43Z" fill="#ffd367" />
      <path d="M122 68V85M152 63V88" stroke="#fbe6cd" stroke-width="8" />
      <path d="M103 71Q120 40 139 71Z" fill="#ff847e" />
      <path d="M129 66Q154 24 174 66Z" fill="#51d6bf" />
      <g fill="#ffed85">
        <circle
          v-for="i in 20"
          :key="i"
          :cx="(i * 31) % 180"
          :cy="((i * i * 7) % 82) + 5"
          :r="(i % 2) + 1"
        />
      </g>
    </g>
  </svg>
</template>
