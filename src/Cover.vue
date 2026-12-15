<script setup lang="ts">
import Fruit from './games/fruit/Fruit.vue'
import Animal from './Animal.vue'
defineProps<{ id: string; kind: string }>()
const rainbow = ['#ff686a', '#ff9b32', '#ffdc46', '#84da64', '#50cfee', '#7186ff', '#cb89f0']
</script>
<template>
  <svg viewBox="0 0 320 190" class="cover">
    <defs>
      <linearGradient :id="id + 'glass'" x1=".2" y1="0" x2=".6" y2="1">
        <stop stop-color="#fff" stop-opacity=".88" />
        <stop offset=".3" stop-color="#72edff" stop-opacity=".14" />
        <stop offset=".69" stop-color="#90adff" stop-opacity=".28" />
        <stop offset=".94" stop-color="#ffbef8" stop-opacity=".95" />
        <stop offset="1" stop-color="#ffffac" />
      </linearGradient>
    </defs>
    <g fill="white" opacity=".31">
      <circle cx="38" cy="155" r="63" />
      <circle cx="284" cy="170" r="79" />
      <circle cx="18" cy="24" r="5" />
      <circle cx="296" cy="76" r="7" />
    </g>
    <g
      v-for="([x, y, r], i) in [
        [43, 48, 1],
        [266, 30, 0.7],
        [80, 107, 0.7],
        [289, 116, 1],
        [106, 23, 0.55],
      ]"
      :key="i"
      :transform="'translate(' + x + ' ' + y + ') scale(' + r + ')'"
    >
      <path
        d="M0 -12Q2 -2 11 0Q2 2 0 12Q-2 2 -11 0Q-2 -2 0 -12"
        :fill="i % 2 ? '#fff585' : 'white'"
        stroke="white"
        stroke-width="2"
      />
    </g>
    <g v-if="id === 'fruit'">
      <Fruit :type="1" transform="translate(77 110) rotate(-24) scale(.82)" />
      <Fruit :type="2" transform="translate(247 77) rotate(18) scale(.78)" />
      <Fruit :type="0" cut transform="translate(151 82) rotate(-20) scale(1.38)" />
      <Fruit :type="0" cut transform="translate(168 116) rotate(160) scale(1.38)" />
      <path d="M28 154 Q166 95 303 33 Q172 112 28 154" fill="#fff" />
    </g>
    <g v-else-if="id === 'memory'" stroke="#96594a" stroke-width="3.5">
      <g
        v-for="(k, i) in ['chick', 'bunny', 'bunny']"
        :key="k + i"
        :transform="
          'translate(' +
          (41 + 80 * i) +
          ' ' +
          (i === 1 ? 22 : 49) +
          ') rotate(' +
          (i - 1) * 14 +
          ' 40 65)'
        "
      >
        <rect width="86" height="118" rx="14" fill="#f39a67" y="5" />
        <rect width="86" height="118" rx="14" fill="#fffdf1" />
        <rect
          width="70"
          height="102"
          x="8"
          y="8"
          rx="9"
          :fill="i === 0 ? '#ff8f9f' : '#ffe3e3'"
          stroke="none"
        />
        <text
          v-if="!i"
          x="43"
          y="83"
          font-size="72"
          text-anchor="middle"
          fill="white"
          stroke="none"
          font-weight="900"
        >
          ?
        </text>
        <Animal v-else :kind="k" y="15" width="86" height="86" stroke="none" :wink="i === 2" />
      </g>
    </g>
    <g v-else>
      <g v-if="id === 'mole'">
        <path d="M-50 148Q80 90 140 126T370 96V210H-50" fill="#9cd752" />
        <ellipse cx="158" cy="162" rx="104" ry="24" fill="#77432c" stroke="#d9914a" stroke-width="10" />
        <path d="M196 113L242 39" stroke="#854832" stroke-width="20" />
        <path d="M196 113L242 39" stroke="#ffb45a" stroke-width="13" />
      </g>
      <ellipse cx="161" cy="165" rx="71" ry="13" fill="#613923" opacity=".13" />
      <g :transform="'rotate(' + (id === 'mole' ? -9 : 7) + ' 160 94)'">
        <ellipse cx="160" cy="146" rx="51" ry="31" fill="#fff2cd" stroke="#78442c" stroke-width="4" />
        <Animal
          :kind="kind"
          x="82"
          :y="id === 'piano' ? 0 : 10"
          width="156"
          height="150"
          :wink="id !== 'draw'"
        />
      </g>
      <g v-if="id === 'mole'" transform="translate(247 50) rotate(31)" stroke="#82402b" stroke-width="4">
        <rect x="-44" y="-23" width="88" height="46" rx="11" fill="#ff6856" />
        <rect
          v-for="x in [-50, 29]"
          :key="x"
          :x="x"
          y="-30"
          width="21"
          height="60"
          rx="8"
          fill="#ffbe45"
        />
      </g>
      <g v-if="id === 'bubble'">
        <g
          v-for="([x, y, r], i) in [
            [67, 79, 31],
            [239, 122, 40],
            [259, 55, 16],
            [108, 139, 19],
            [37, 137, 11],
            [198, 26, 12],
          ]"
          :key="i"
          :transform="'translate(' + x + ' ' + y + ') scale(' + r / 32 + ')'"
        >
          <circle r="32" :fill="'url(#' + id + 'glass)'" stroke="#fff" stroke-width="2.5" />
          <path
            d="M-22 -9Q-18 -21 -6 -23M9 24L17 20"
            stroke="white"
            stroke-width="6"
            fill="none"
            stroke-linecap="round"
          />
          <circle cx="-5" cy="-12" r="3" fill="white" />
        </g>
      </g>
      <g v-if="id === 'piano'">
        <g v-for="(c, i) in rainbow" :key="c" :transform="'translate(' + (48 + i * 32) + ' 128)'">
          <rect width="32" height="49" rx="6" :fill="c" stroke="#77402f" stroke-width="3" />
          <rect x="6" y="5" width="20" height="5" rx="2" fill="#fff9" />
        </g>
        <path
          d="M49 88V52L78 42V79M244 72V36L266 44"
          stroke="#8653ae"
          stroke-width="8"
          fill="none"
          stroke-linejoin="round"
        />
        <g fill="#8653ae">
          <ellipse
            v-for="[x, y] in [
              [42, 88],
              [71, 79],
              [237, 72],
            ]"
            :key="x"
            :cx="x"
            :cy="y"
            rx="11"
            ry="9"
          />
        </g>
      </g>
      <g v-if="id === 'draw'" stroke="#773e2a" stroke-width="3">
        <path d="M140 138C109 108 49 111 51 147S116 188 156 170Q175 150 140 138" fill="#fff3c3" />
        <circle
          v-for="(c, i) in rainbow.slice(0, 5)"
          :key="c"
          :cx="70 + i * 17"
          :cy="[143, 131, 146, 160, 152][i]"
          r="8"
          :fill="c"
          stroke="none"
        />
        <g transform="translate(246 91) rotate(26)">
          <rect x="-9" width="18" height="92" rx="9" fill="#ff9252" />
          <rect x="-13" y="-13" width="26" height="30" rx="6" fill="#e7ebff" />
          <path d="M0 -64Q-45 -14 0 -10Q41 -16 0 -64" fill="#fd578b" />
        </g>
      </g>
      <g v-if="!['piano', 'draw'].includes(id)" fill="#fff4d6" stroke="#79402b" stroke-width="3.5">
        <ellipse v-for="x in [114, 202]" :key="x" :cx="x" cy="152" rx="17" ry="13" />
      </g>
      <g v-if="id === 'shape'" stroke="white" stroke-width="4" stroke-linejoin="round">
        <path d="M45 90L78 148H12Z" fill="#9d7eef" />
        <circle cx="256" cy="122" r="26" fill="#ff755e" />
        <rect x="55" y="27" width="38" height="38" rx="6" fill="#ffc540" transform="rotate(15 74 46)" />
      </g>
      <g v-if="id === 'count'" v-for="x in [58, 263]" :transform="'translate(' + x + ' 120)'">
        <path d="M0 -18Q-12 -48 17 -43L2 -22" fill="#5eae56" />
        <path
          d="M0 -19C-46 -40 -32 39 0 24C32 39 46 -40 0 -19"
          fill="#ff5c4c"
          stroke="#9d402a"
          stroke-width="3"
        />
        <ellipse cx="-15" cy="-6" rx="4" ry="7" fill="white" />
      </g>
      <path
        v-if="id === 'puzzle'"
        d="M159 0V38C196 6 195 79 159 61V190M0 100H94C68 60 141 60 119 100H221C195 136 267 136 246 100H320"
        stroke="white"
        fill="none"
        stroke-width="5"
      />
      <g
        v-if="id === 'blocks'"
        v-for="([x, y], i) in [
          [40, 104],
          [40, 65],
          [246, 111],
          [246, 72],
          [246, 33],
        ]"
        :transform="'translate(' + x + ' ' + y + ')'"
      >
        <rect width="38" height="38" rx="6" :fill="rainbow[i]" stroke="white" stroke-width="3" />
      </g>
      <g v-if="id === 'duo'" v-for="x of [52, 266]" :transform="'translate(' + x + ' 98)'">
        <path
          d="M0 -37L12 -11 40 -9 20 10 25 37 0 23 -25 37 -20 10 -40 -9 -12 -11Z"
          fill="#ffce29"
          stroke="white"
          stroke-width="5"
          stroke-linejoin="round"
        />
      </g>
      <circle
        v-if="id === 'balls'"
        v-for="([x, y, r], i) in [
          [60, 70, 21],
          [80, 135, 25],
          [262, 116, 26],
          [242, 50, 18],
          [35, 115, 12],
        ]"
        :cx="x"
        :cy="y"
        :r="r"
        :fill="rainbow[i]"
        stroke="white"
        stroke-width="4"
      />
      <g
        v-if="id === 'words'"
        v-for="(x, i) of [34, 225]"
        :transform="'translate(' + x + ' 87) rotate(' + (i ? 12 : -12) + ' 30 35)'"
      >
        <rect width="60" height="70" rx="9" fill="#fff8e9" stroke="#e98d75" stroke-width="3" />
        <text x="30" y="50" font-size="40" text-anchor="middle" fill="#926249">
          {{ i ? '月' : '日' }}
        </text>
      </g>
      <slot />
    </g>
  </svg>
</template>
