<script setup lang="ts">
import { ref, computed } from 'vue'
import { X, LockKeyhole, Delete } from '@lucide/vue'
import Animal from './Animal.vue'
import { select, add, family, animals, paired, pair, sync, disconnect, syncText } from './platform'
const key = ref('')
async function connect() {
  busy.value = true
  await pair(key.value)
  key.value = ''
  busy.value = false
}
function editWords(e: Event) {
  const words = (e.target as HTMLTextAreaElement).value
    .split('\n')
    .map((x) => x.trim().slice(0, 16))
    .filter(Boolean)
    .slice(0, 12)
  if (words.length) p.words = words
}
import { ready, update, upgrade, load, downloaded } from './offline'
import { day, totals, usageFor } from './platform'
const periods = [
  ['minutes', '工作日每天'],
  ['weekend', '周末每天'],
  ['session', '连续游戏上限'],
  ['rest', '休息时长'],
] as const
const times = [0, 1, 5, 10, 15, 20, 30, 45, 60, 90, 120]
const sections = ['时间', '游戏', '统计', '家庭', '设备']
const days = ref(1),
  tab = ref('时间'),
  info = ref(''),
  busy = ref(false)
function duration(s: number) {
  return Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒'
}
const stats = computed(() =>
  games
    .map((g) => {
      let seconds = 0
      for (let i = 0; i < days.value; i++) {
        const d = new Date()
        d.setDate(d.getDate() - i)
        seconds += usageFor(day(d))[g.id] || 0
      }
      return { name: g.name, seconds }
    })
    .sort((a, b) => b.seconds - a.seconds),
)
const total = computed(() => stats.value.reduce((v, g) => v + g.seconds, 0))
async function download(ids: string[]) {
  busy.value = true
  info.value = '下载中…'
  try {
    for (const id of ids) await load(id)
    info.value = '下载完成'
  } catch {
    info.value = '下载失败，请联网重试'
  }
  busy.value = false
}
function bonus() {
  p.bonus = (p.bonusDay === day() ? p.bonus : 0) + 10
  p.bonusDay = day()
}
import { profile as p, save, games } from './platform'
const emit = defineEmits(['close'])
const pin = ref(''),
  first = ref(''),
  open = ref(false),
  msg = ref(''),
  setting = ref(!localStorage.pin)
const prompt = computed(() =>
  setting.value ? (first.value ? '再输入一次确认' : '首次使用，请家长设置四位密码') : '请输入家长密码',
)
async function digit(i: number) {
  if (!crypto.subtle) {
    msg.value = '请使用 HTTPS 或 localhost 打开'
    return
  }
  if (pin.value.length >= 4) return
  if (Number(localStorage.delay) > Date.now()) {
    msg.value = '请稍后再试'
    return
  }
  msg.value = ''
  pin.value += i
  if (pin.value.length < 4) return
  const value = pin.value
  if (setting.value && !first.value) {
    first.value = value
    pin.value = ''
    return
  }
  if (setting.value && first.value !== value) {
    msg.value = '两次输入不一致'
    first.value = pin.value = ''
    return
  }
  const salt = (localStorage.salt ||= crypto.randomUUID())
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + value))),
  ).join('.')
  if (setting.value) localStorage.pin = hash
  if (localStorage.pin === hash) {
    open.value = true
    setting.value = false
    localStorage.tries = 0
  } else {
    msg.value = '密码错误'
    localStorage.tries = Number(localStorage.tries || 0) + 1
    if (+localStorage.tries % 5 === 0) localStorage.delay = Date.now() + 30000
  }
  first.value = pin.value = ''
}
function close() {
  p.name = p.name.trim() || '小宝贝'
  p.from ||= '00:00'
  p.until ||= '00:00'
  save()
  emit('close')
  void sync()
}
</script>
<template>
  <div class="veil parent">
    <div class="panel" :class="{ mini: !open }">
      <button class="circle close" aria-label="关闭" @click="close"><X /></button>
      <template v-if="!open">
        <LockKeyhole />
        <h2>{{ prompt }}</h2>
        <div>{{ '● '.repeat(pin.length) + '○ '.repeat(4 - pin.length) }}</div>
        <div class="msg">{{ msg }}</div>
        <div class="pad">
          <button v-for="n in 9" :key="n" @click="digit(n)">{{ n }}</button><span /><button
            @click="digit(0)"
          >
            0</button
          ><button aria-label="退格" @click="pin = pin.slice(0, -1)"><Delete /></button>
        </div>
      </template>
      <template v-else>
        <h2>家长中心 · {{ p.name }}</h2>
        <div class="sections">
          <button v-for="name in sections" :class="{ selected: tab === name }" @click="tab = name">
            {{ name }}
          </button>
        </div>
        <template v-if="tab === '时间'">
          <div class="notice">
            今天已玩 {{ duration(totals()) }}
            <span v-if="p.bonusDay === day()"> · 已奖励 {{ p.bonus }} 分钟</span>
          </div>
          <label v-for="[key, title] of periods"
            >{{ title
            }}<select v-model="p[key]">
              <option
                v-for="n of times"
                v-show="n || key === 'session'"
                :disabled="!n && key !== 'session'"
                :value="n"
              >
                {{ n ? n + ' 分钟' : '不限制' }}
              </option>
            </select></label
          >
          <label>开始时间<input type="time" v-model="p.from" required /></label>
          <label>结束时间<input type="time" v-model="p.until" required /></label>
          <small>开始和结束相同表示全天开放。结束早于开始时跨午夜。</small>
          <div class="actions">
            <button class="secondary" @click="bonus">今天加 10 分钟</button
            ><button
              class="secondary"
              @click="
                () => {
                  p.spent = p.breakUntil = 0
                  info = '已重置本次休息'
                }
              "
            >
              跳过休息
            </button>
          </div>
          <label>暂停所有游戏<input type="checkbox" v-model="p.blocked" /></label>
        </template>
        <template v-if="tab === '游戏'">
          <label
            >游戏难度<select v-model="p.level">
              <option :value="1">轻松</option>
              <option :value="2">挑战</option>
            </select></label
          >
          <h3>允许玩的游戏</h3>
          <label v-for="g in games" :key="g.id"
            >{{ g.name
            }}<input
              type="checkbox"
              :checked="!p.hidden.includes(g.id)"
              @change="
                p.hidden = p.hidden.includes(g.id)
                  ? p.hidden.filter((x) => x !== g.id)
                  : [...p.hidden, g.id]
              "
          /></label>
        </template>
        <template v-if="tab === '统计'">
          <label
            >统计范围<select v-model="days">
              <option :value="1">今天</option>
              <option :value="7">近 7 天</option>
            </select></label
          >
          <h3>共 {{ duration(total) }}</h3>
          <div v-for="item in stats" :key="item.name" class="stat">
            {{ item.name }} <span>{{ duration(item.seconds) }}</span>
            <div :style="{ width: (item.seconds * 100) / Math.max(1, total) + '%' }"></div>
          </div>
        </template>
        <template v-if="tab === '家庭'">
          <label
            >当前孩子<select :value="p.id" @change="select(($event.target as HTMLSelectElement).value)">
              <option v-for="c in family" :value="c.id">{{ c.name }}</option>
            </select></label
          >
          <label
            >昵称<input v-model="p.name" maxlength="12" @blur="p.name = p.name.trim() || '小宝贝'"
          /></label>
          <div class="avatars">
            <button v-for="k of animals" @click="p.avatar = k" :class="{ selected: p.avatar === k }">
              <Animal :kind="k" />
            </button>
          </div>
          <button v-if="family.length < 8" class="secondary" @click="add">添加孩子</button>
          <h3>认字卡内容</h3>
          <small>每行一个词语，最多 12 个。轻点卡片可以听发音。</small>
          <textarea :value="p.words.join('\n')" rows="4" @change="editWords"></textarea>
          <h3>家庭同步</h3>
          <div class="notice">{{ syncText }}</div>
          <small
            >第一台设备上传档案，后续配对会用服务器档案替换本机档案。同步昵称、设置、认字卡和游戏时长。请只配对家人使用的设备。</small
          >
          <input
            type="password"
            v-model="key"
            placeholder="服务器家庭密钥"
            autocomplete="off"
            style="max-width: 100%"
          />
          <button class="secondary" :disabled="!key || busy" @click="connect">
            {{ paired ? '重新配对' : '配对这台设备' }}
          </button>
          <div v-if="paired" class="actions">
            <button class="secondary" @click="sync">立即同步</button
            ><button class="secondary" @click="disconnect">解除配对</button>
          </div>
        </template>
        <template v-if="tab === '设备'">
          <button v-if="update" class="primary" @click="upgrade">安装新版本</button>
          <button
            class="secondary"
            @click="
              () => {
                setting = true
                open = false
              }
            "
          >
            修改本机家长密码
          </button>
          <h3>离线游戏</h3>
          <small v-if="!ready">请在正式版通过 HTTPS 打开，等离线服务就绪后重试。</small>
          <template v-else>
            <button class="secondary" @click="download(games.map((g) => g.id))" :disabled="busy">
              全部下载
            </button>
            <label v-for="g in games" :key="g.id"
              >{{ g.name
              }}<button class="secondary" :disabled="busy" @click="download([g.id])">
                {{ downloaded.includes(g.id) ? '已下载 · 刷新' : '下载' }}
              </button></label
            >
          </template>
        </template>
        <small v-if="info">{{ info }}</small>
        <button class="primary" @click="close">保存并退出</button>
      </template>
    </div>
  </div>
</template>
