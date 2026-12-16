<script setup lang="ts">
import { computed, ref } from 'vue'
import { dateKey } from './client'
import { games } from './core/registry'
import { type Child } from './core/profile'
const props = defineProps<{ children: Child[]; data: any }>()
const start = defineModel<string>('start', { required: true }),
  end = defineModel<string>('end', { required: true })
const child = ref('')
function range(n: number) {
  start.value = dateKey(new Date(Date.now() - (n - 1) * 86400000))
  end.value = dateKey()
}
const rows = computed(() => props.data.usage.filter((r: any) => !child.value || child.value === r.child))
const total = (key: string, filter = (r: any) => true) =>
  rows.value.filter(filter).reduce((a: number, r: any) => a + r[key], 0)
const time = (s: number) => Math.floor(Math.round(s) / 60) + ' 分 ' + (Math.round(s) % 60) + ' 秒'
const dates = computed(() => [...new Set<string>(rows.value.map((r: any) => r.date))].sort().reverse())
const maximum = computed(() =>
  Math.max(1, ...dates.value.map((x) => total('seconds', (r) => r.date === x))),
)
const list = computed(() =>
  games
    .map((g) => ({ ...g, n: total('seconds', (r) => r.game === g.id) }))
    .filter((g) => g.n)
    .sort((a, b) => b.n - a.n),
)
const rounds = computed(() =>
  games
    .map((g) => {
      const rows = (props.data.rounds || []).filter(
        (r: any) => r.game === g.id && (!child.value || r.child === child.value),
      )
      const sum = (k: string) => rows.reduce((n: number, r: any) => n + r[k], 0)
      const details =
        g.id === 'fruit'
          ? '切开 ' +
            sum('cuts') +
            ' 个 · 最高 ' +
            Math.max(0, ...rows.map((r: any) => r.combo)) +
            ' 连切 · 配方 ' +
            sum('recipes') +
            ' 杯'
          : g.id === 'ludo'
            ? '到家 ' +
              sum('goals') +
              ' 架 · 合作 ' +
              rows
                .filter((r: any) => r.mode.includes('合作'))
                .reduce((n: number, r: any) => n + r.games, 0) +
              ' 局 · 助力 ' +
              sum('helps') +
              ' 次 · 获胜 ' +
              sum('wins') +
              ' 局 · 探索 ' +
              sum('missions') +
              ' 次'
            : g.id === 'fish'
            ? '捉鱼 ' +
              sum('hits') +
              ' 条 · 最高 ' +
              Math.max(0, ...rows.map((r: any) => r.combo)) +
              ' 连击 · 任务 ' +
              sum('missions') +
              ' 次'
            : '击中率 ' +
              Math.round((sum('hits') * 100) / (sum('rolls') || 1)) +
              '% · 倒瓶 ' +
              sum('pins') +
              ' 个 · 全中 ' +
              sum('strikes') +
              ' 次 · 补中 ' +
              sum('spares') +
              ' 次'
      const modes = [...new Set<string>(rows.map((r: any) => r.mode))].map((mode) => ({
        mode,
        count: rows.filter((r: any) => r.mode === mode).reduce((n: number, r: any) => n + r.games, 0),
      }))
      return {
        name: g.name,
        modes,
        games: sum('games'),
        avg: time(sum('seconds') / (sum('games') || 1)),
        details,
      }
    })
    .filter((g) => g.games),
)
const events = computed(() =>
  props.data.events.filter(
    (e: any) =>
      (!child.value || child.value === e.child) &&
      dateKey(new Date(e.time)) >= start.value &&
      dateKey(new Date(e.time)) <= end.value,
  ),
)
</script>
<template>
  <section class="box">
    <select v-model="child">
      <option value="">全部孩子</option>
      <option v-for="p in children" :key="p.id" :value="p.id">{{ p.name }}</option>
    </select>
    <div class="row">
      <button v-for="n in [1, 7, 30]" :key="n" @click="range(n)">
        {{ n === 1 ? '今天' : '近 ' + n + ' 天' }}
      </button>
    </div>
    <div class="row">
      <input aria-label="开始日期" type="date" v-model="start" />至<input
        aria-label="结束日期"
        type="date"
        v-model="end"
      />
    </div>
    <h2>{{ time(total('seconds')) }}</h2>
    <p>启动 {{ total('plays') }} 次 · 平均 {{ time(total('seconds') / (total('plays') || 1)) }}</p>
  </section>
  <section v-if="!child" class="box">
    <h3>按孩子</h3>
    <div v-for="p in children" :key="p.id" class="line">
      <span>{{ p.name }}</span><b>{{ time(total('seconds', (r) => r.child === p.id)) }}</b>
    </div>
  </section>
  <section class="box">
    <h3>每日趋势</h3>
    <p v-if="!dates.length">所选日期暂无游戏记录</p>
    <div v-for="d in dates" :key="d">
      <div class="line">
        <span>{{ d }}</span>{{ time(total('seconds', (r) => r.date === d)) }}
      </div>
      <progress :value="total('seconds', (r) => r.date === d)" :max="maximum" />
    </div>
  </section>
  <section class="box">
    <h3>游戏用时</h3>
    <div v-for="g in list" :key="g.id">
      <div class="line">
        {{ g.name }}<span>{{ time(g.n) }}</span>
      </div>
      <progress :value="g.n" :max="list[0].n" />
    </div>
  </section>
  <section class="box">
    <h3>完成对局</h3>
    <p v-if="!rounds.length">所选日期还没有完成的对局</p>
    <div class="round-summary" v-for="r in rounds" :key="r.name">
      <strong>{{ r.name }} · {{ r.games }} 局</strong>
      <p>平均每局 {{ r.avg }}</p>
      <p>{{ r.details }}</p>
      <small>{{ r.modes.map((m) => m.mode + ' ' + m.count + ' 局').join(' · ') }}</small>
    </div>
    <small>按完成日期统计，不含暂停时间。保龄球击中率为至少击倒一瓶的投球占比。</small>
  </section>
  <section class="box">
    <h3>最高分与奖励记录</h3>
    <p v-for="e in events" :key="e.id">
      {{ dateKey(new Date(e.time)) }} · {{ children.find((p) => p.id === e.child)?.name }} ·
      {{ e.label }} {{ e.amount }}{{ e.kind === 'score' ? ' 分' : e.kind === 'bonus' ? ' 分钟' : ' ⭐' }}
    </p>
  </section>
</template>
