<script setup lang="ts">
import { ref } from 'vue'
import { games } from './core/registry'
import { animals, type Child } from './core/profile'
import Animal from './Animal.vue'
import { symbols } from './client'
const props = defineProps<{ child: Child }>()
const emit = defineEmits<{ save: [p: Child, pattern?: string]; close: [] }>()
const p = ref(props.child)
const pattern = ref<string>()
const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const section = ref('资料')
for (const g of games) {
  p.value.options[g.id] ??= { minutes: 0, level: 0 }
  if (p.value.denyNew && !p.value.known.includes(g.id) && !p.value.hidden.includes(g.id))
    p.value.hidden.push(g.id)
}
function submit() {
  p.value.known = games.map((g) => g.id)
  emit('save', p.value, pattern.value)
}
</script>
<template>
  <section class="box">
    <div class="line">
      <h2>{{ p.rev ? p.name : '添加孩子' }}</h2>
      <button @click="emit('close')">取消</button>
    </div>
    <div class="row">
      <button
        v-for="s in ['资料', '时间', '游戏']"
        :key="s"
        :class="{ green: section === s }"
        @click="section = s"
      >
        {{ s }}
      </button>
    </div>
    <template v-if="section === '资料'">
      <label>昵称<input v-model.trim="p.name" maxlength="16" /></label>
      <label
        >年龄段<select v-model="p.age">
          <option v-for="age in ['未设置', '3–5 岁', '6–8 岁', '9–12 岁', '12 岁以上']" :key="age">
            {{ age }}
          </option>
        </select></label
      >
      <div class="row">
        <button v-for="a in animals" :key="a" :class="{ green: a === p.avatar }" @click="p.avatar = a">
          <Animal :kind="a" />
        </button>
      </div>
      <h3>共享设备图案密码</h3>
      <p>
        {{
          pattern === undefined
            ? p.protected
              ? '已设置，点图案重设'
              : '可选，依次点选四个图案'
            : pattern
              ? pattern
                  .split('')
                  .map((n) => symbols[+n - 1])
                  .join(' ')
              : '保存后取消密码'
        }}
      </p>
      <div class="row">
        <button
          v-for="(s, i) in symbols"
          :key="s"
          @click="pattern = (pattern || '').slice(0, 3) + (i + 1)"
        >
          {{ s }}</button><button @click="pattern = ''">清除</button>
      </div>
    </template>
    <template v-if="section === '时间'">
      <label>逐日设置<input type="checkbox" v-model="p.custom" /></label>
      <template v-if="!p.custom">
        <label>工作日分钟<input type="number" min="0" max="1440" v-model.number="p.minutes" /></label>
        <label>周末分钟<input type="number" min="0" max="1440" v-model.number="p.weekend" /></label>
        <div class="row">
          <input type="time" v-model="p.from" />至<input type="time" v-model="p.until" />
        </div>
      </template>
      <template v-else>
        <details v-for="(d, i) of p.week" :key="i">
          <summary>{{ days[i] }} · {{ d.minutes }} 分钟 · {{ d.windows.length }} 个时段</summary>
          <label>每日分钟<input type="number" v-model.number="d.minutes" /></label>
          <div class="row" v-for="(w, j) in d.windows" :key="j">
            <input
              type="time"
              :value="w.slice(0, 5)"
              @change="d.windows[j] = ($event.target as HTMLInputElement).value + w.slice(5)"
            />
            <input
              type="time"
              :value="w.slice(6)"
              @change="d.windows[j] = w.slice(0, 6) + ($event.target as HTMLInputElement).value"
            />
            <button @click="d.windows.splice(j, 1)">移除</button>
          </div>
          <button @click="d.windows.push('18:00-20:00')">添加时段</button>
        </details>
      </template>
      <p>起止相同全天开放。没有时段则全天关闭。以下填 0 表示不单独限制。</p>
      <label>连续游戏分钟<input type="number" v-model.number="p.session" /></label>
      <label>休息分钟<input type="number" v-model.number="p.rest" /></label>
      <label>娱乐时间上限（分钟）<input type="number" v-model.number="p.fun" /></label>
    </template>
    <template v-if="section === '游戏'">
      <label
        >默认难度<select v-model="p.level">
          <option :value="1">轻松</option>
          <option :value="2">挑战</option>
        </select></label
      >
      <label>允许摄像头手势<input type="checkbox" v-model="p.camera" /></label>
      <p>视频只在设备上处理。每日分钟填 0 表示跟随总额度。</p>
      <section v-for="g in games" :key="g.id" class="game-prefs">
        <div class="line">
          <label
            ><input
              type="checkbox"
              :checked="!p.hidden.includes(g.id)"
              @change="
                p.hidden = p.hidden.includes(g.id)
                  ? p.hidden.filter((id) => id !== g.id)
                  : [...p.hidden, g.id]
              "
            />{{ g.name }}</label
          >
          <div class="row">
            <input
              type="number"
              :aria-label="g.name + '每日分钟'"
              v-model.number="p.options[g.id].minutes"
            />
            <select v-model="p.options[g.id].level">
              <option :value="0">默认</option>
              <option v-for="level in g.difficulty" :key="level" :value="level">
                {{ ['', '轻松', '挑战'][level] || '难度 ' + level }}
              </option>
            </select>
          </div>
        </div>
        <details>
          <summary>{{ g.name }} · 玩法与辅助</summary>
          <label
            >{{
              g.id === 'bowling'
                ? '辅助瞄准和补中提示'
                : g.id === 'fish'
                  ? '显示瞄准虚线'
                  : '自适应提示'
            }}
            <input
              type="checkbox"
              :checked="p.options[g.id].assist !== false"
              @change="p.options[g.id].assist = p.options[g.id].assist === false"
          /></label>
          <label
            >允许{{
              g.id === 'fruit' || g.id === 'fish'
                ? '计时挑战'
                : g.id === 'ludo'
                  ? '竞速比赛'
                  : '亲子对战'
            }}
            <input
              type="checkbox"
              :checked="p.options[g.id].competition !== false"
              @change="p.options[g.id].competition = p.options[g.id].competition === false"
          /></label>
          <label>低刺激模式<input type="checkbox" v-model="p.options[g.id].calm" /></label>
          <label v-if="g.id !== 'fruit' && g.id !== 'fish'"
            >加快回合动画<input type="checkbox" v-model="p.options[g.id].fast"
          /></label>
          <template v-if="g.id === 'bowling'">
            <label
              >跟随镜头<input
                type="checkbox"
                :checked="p.options[g.id].cameraMotion !== false"
                @change="p.options[g.id].cameraMotion = p.options[g.id].cameraMotion === false"
            /></label>
            <label
              >全中慢动作<input
                type="checkbox"
                :checked="p.options[g.id].slowmo !== false"
                @change="p.options[g.id].slowmo = p.options[g.id].slowmo === false"
            /></label>
          </template>
        </details>
      </section>
    </template>
    <button class="green" @click="submit">保存档案</button>
  </section>
</template>
