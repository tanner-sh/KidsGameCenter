<script setup lang="ts">
import { computed, ref, onMounted, watch, watchEffect } from 'vue'
import { scene, appMounted } from './updates/client'
import { House, Users, ChartNoAxesColumn, TabletSmartphone, Settings, LockKeyhole } from '@lucide/vue'
import { set } from 'idb-keyval'
import { request, dateKey, live } from './client'
import { defaults, day, type Child } from './core/profile'
import { games, slots, slotInfo } from './core/registry'
import { slotValue } from './core/storage'
import Devices from './Devices.vue'
import { limits } from './rules'
import Animal from './Animal.vue'
import ChildEditor from './ChildEditor.vue'
import Report from './Report.vue'
const structuredCloneSafe = (p: Child): Child => JSON.parse(JSON.stringify(p))
const headings: Record<string, string> = {
  setup: '创建家庭管理员',
  login: '家长登录',
  join: '加入家庭',
  recover: '重设密码',
  unlock: '本机解锁',
}
function edit(p?: Child) {
  switchTab(1)
  editing.value = p ? structuredCloneSafe(p) : defaults()
}
const tabs = ['首页', '孩子', '统计', '设备', '设置']
const icons = [House, Users, ChartNoAxesColumn, TabletSmartphone, Settings, LockKeyhole]
const tab = ref(0),
  action = ref('login'),
  name = ref(''),
  password = ref(''),
  code = ref(''),
  pin = ref('')
const status = ref<any>({}),
  dashboard = ref<any>(),
  error = ref(''),
  notice = ref(''),
  recovery = ref(''),
  busy = ref(false)
const editing = ref<Child>(),
  binding = ref<any>(),
  pairCode = ref(''),
  qr = ref(''),
  invite = ref(''),
  itemName = ref(''),
  cost = ref(5)
const start = ref(dateKey(new Date(Date.now() - 29 * 86400000))),
  end = ref(dateKey()),
  now = ref(Date.now())
const children = computed<Child[]>(
  () => dashboard.value?.children.map((p: Child) => ({ ...defaults(), ...p })) || [],
)
const active = computed(() => children.value.filter((c) => !c.archived))
const user = computed(() => dashboard.value?.user)
const admin = computed(() => user.value?.role === 'admin')
const local = ref<Child[]>(JSON.parse(localStorage.children || '[]'))
const gameName = (id: string) => games.find((g) => g.id === id)?.name || id
function progressLabel(slot: string) {
  const info = slotInfo.get(slot)
  if (!info) return ''
  const { game, name, level } = info
  const difficulty = ['', '轻松', '挑战难度'][level] || '难度 ' + level
  return [game.name, difficulty, game.slotLabels?.[name] ?? name].join(' · ')
}
const online = (d: any) => now.value - d.last < 15000
const when = (t: number) => (t ? new Date(t).toLocaleString('zh-CN') : '尚未连接')
const devices = (id: string) => dashboard.value.devices.filter((d: any) => online(d) && d.active === id)
const used = (id: string) =>
  dashboard.value.usage.reduce(
    (n: number, r: any) => n + (r.child === id && r.date === dateKey() ? r.seconds : 0),
    0,
  )
function remaining(p: Child) {
  return Math.ceil(limits(p, used(p.id), now.value, day()).left / 60)
}
let connect: (() => void) | undefined,
  last = Date.now(),
  sequence = 0
async function refresh() {
  const seq = ++sequence
  try {
    const data = await request('dashboard', {
      start: tab.value === 2 ? start.value : dateKey(new Date(Date.now() - 29 * 86400000)),
      end: tab.value === 2 ? end.value : dateKey(),
    })
    if (seq !== sequence) return
    dashboard.value = data
    // 本机打开家长中心时，游戏端不会轮询，及时移除失效的授权。
    const grant = JSON.parse(localStorage['forest-offline'] || 'null')
    if (grant) {
      const d = data.devices.find((item: any) => item.id === grant.device)
      if (!d || d.paused || d.child !== grant.id || d.offlineDays !== (grant.days ?? 1))
        localStorage.removeItem('forest-offline')
    }
    localStorage.lastMode = 'parent'
    if (!connect)
      connect = live(true, () => {
        if (dashboard.value) void refresh()
      })
    else connect()
  } catch (e: any) {
    if (e.status === 401) {
      dashboard.value = null
      await init()
    } else error.value = '刷新失败，请检查网络'
  }
}
async function init() {
  try {
    status.value = await request('status')
    if (status.value.logged) await refresh()
    else action.value = !status.value.initialized ? 'setup' : status.value.pin ? 'unlock' : 'login'
  } catch {
    error.value = '连接失败，请刷新页面'
  }
}
async function perform(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  notice.value = error.value = ''
  try {
    await fn()
  } catch (e: any) {
    error.value = e.message || '操作未完成'
  } finally {
    busy.value = false
  }
}
function authenticate(op: string) {
  void perform(async () => {
    const data = await request(op, {
      name: name.value,
      password: password.value,
      code: code.value,
      pin: pin.value,
    })
    recovery.value = data.recovery || ''
    code.value = pin.value = password.value = ''
    await refresh()
  })
}
function pass(register = false) {
  void perform(async () => {
    const { startRegistration, startAuthentication } = await import('@simplewebauthn/browser')
    const { id, options } = await request('pass-options', { register })
    const response = register
      ? await startRegistration({ optionsJSON: options })
      : await startAuthentication({ optionsJSON: options })
    await request('pass-verify', { register, response, id })
    await refresh()
    notice.value = register ? '已添加通行密钥' : ''
  })
}
function mutate(op: string, b: any = {}, success = '已保存') {
  return perform(async () => {
    const result = await request(op, b)
    if (op === 'leave') localStorage.removeItem('forest-offline')
    if (op === 'pair') {
      pairCode.value = result.code
      qr.value = await (
        await import('qrcode')
      ).toDataURL(location.origin + '/#' + result.code, { width: 180 })
      setTimeout(() => {
        if (pairCode.value === result.code) pairCode.value = qr.value = ''
      }, 300000)
    }
    if (op === 'invite') invite.value = result.code
    if (op === 'child') editing.value = undefined
    if (['approve', 'device'].includes(op)) {
      binding.value = null
      pairCode.value = qr.value = ''
    }
    if (op === 'pin') pin.value = ''
    if (op === 'shop') itemName.value = ''
    notice.value = success
    await refresh()
  })
}
function confirmAction(op: string, b: any, label: string) {
  if (confirm(label)) void mutate(op, b)
}
async function toGames() {
  try {
    await request('lock')
    localStorage.lastMode = 'play'
    location.replace(dashboard.value ? '/?view=play' : '/')
  } catch {
    error.value = '未能锁定家长权限，请联网后重试'
  }
}
function lock(logout = false) {
  if (logout) localStorage.removeItem('lastMode')
  adminPassword.value = clearText.value = ''
  dashboard.value = null
  sequence++
  editing.value = undefined
  binding.value = null
  recovery.value = invite.value = pairCode.value = qr.value = pin.value = password.value = ''
  void request(logout ? 'logout' : 'lock')
    .then(init)
    .catch(() => location.reload())
}
function saveChild(p: Child, pattern?: string) {
  void mutate('child', { id: p.rev ? p.id : '', profile: p, rev: p.rev, pattern })
}
async function migrate(p: Child) {
  await perform(async () => {
    const existing = children.value.find((x) => (x.id === p.id || x.name === p.name) && !x.archived)
    const merge =
      existing && confirm('发现同名档案。确定合并使用时长并保留云端规则与已有存档？取消可另建档案。')
    if (!confirm('将备份并导入「' + p.name + '」的设置、时长和本机存档。继续吗？')) return
    const saves = []
    for (const slot of slots) {
      const value = await slotValue(p, slot)
      if (value !== null) saves.push({ slot, value })
    }
    await set('before-import:' + p.id + ':' + Date.now(), {
      profile: JSON.parse(JSON.stringify(p)),
      saves,
    })
    const target = merge ? existing! : Object.assign(defaults(), p)
    if (existing && !merge) target.name = target.name.slice(0, 12) + '（导入）'
    await request('import', {
      id: merge ? target.id : '',
      rev: target.rev,
      profile: target,
      saves,
      usage: p.usage,
      source: localStorage.device || p.id,
    })
    notice.value = '已导入，原始数据仍保留在本机'
    await refresh()
  })
}
const clearText = ref(''),
  adminPassword = ref('')
watchEffect(() => {
  scene.value =
    dashboard.value &&
    !busy.value &&
    !editing.value &&
    !binding.value &&
    !pairCode.value &&
    !clearText.value &&
    !adminPassword.value &&
    !itemName.value
      ? 'parent'
      : 'busy'
})
function clearFamily() {
  if (!confirm('将清空全部档案、设备、奖励、其他家长和通行密钥，仅保留管理员账号及本地备份。确定继续？'))
    return
  void perform(async () => {
    await request('clear-family', { confirm: clearText.value, password: adminPassword.value })
    localStorage.removeItem('forest-offline')
    location.reload()
  })
}
function remove(p: Child) {
  const password = adminPassword.value
  if (password && confirm('永久删除该档案和游戏记录？'))
    void mutate('delete', { id: p.id, password }).then(() => (adminPassword.value = ''))
}
function switchTab(i: number) {
  tab.value = i
  editing.value = undefined
  binding.value = null
  notice.value = error.value = ''
  window.scrollTo(0, 0)
  void refresh()
}
watch([start, end], () => {
  if (dashboard.value) void refresh()
})
onMounted(() => {
  void init().then(appMounted)
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  window.addEventListener('pagehide', () => {
    if (dashboard.value && status.value.bound)
      void fetch('/api/lock', {
        method: 'POST',
        headers: { 'X-Forest': '1' },
        body: '{}',
        keepalive: true,
      }).catch(() => {})
  })
  for (const ev of ['pointerdown', 'keydown', 'scroll'])
    window.addEventListener(ev, () => (last = Date.now()))
  setInterval(() => {
    now.value = Date.now()
    if (!dashboard.value) return
    if (now.value - last > 600000) {
      lock()
      return
    }
    if (!document.hidden) void refresh()
  }, 5000)
})
</script>
<template>
  <div class="parents">
    <div class="wrap">
      <div class="top">
        <button @click="toGames">{{ user ? '进入游戏' : '‹ 返回首页' }}</button><b>森林游乐园</b
        ><button v-if="user" @click="lock()">锁定</button>
      </div>
      <div class="alert" v-if="error || notice" @click="error = notice = ''">
        {{ error || notice }} ×
      </div>
      <section v-if="!user" class="box login">
        <Animal kind="fox" wink />
        <h2>{{ headings[action] }}</h2>
        <p v-if="action === 'setup'">仅首次使用。请使用 Mac mini 上的初始化码。</p>
        <form @submit.prevent="authenticate(action)">
          <template v-if="action !== 'unlock'">
            <input required v-model.trim="name" autocomplete="username" placeholder="家长用户名" />
            <input
              required
              type="password"
              :autocomplete="action === 'login' ? 'current-password' : 'new-password'"
              v-model="password"
              placeholder="密码，至少 10 位"
            />
            <input
              v-if="action !== 'login'"
              required
              v-model.trim="code"
              :placeholder="
                action === 'setup' ? '初始化码' : action === 'join' ? '家长邀请码' : '一次性恢复码'
              "
            />
          </template>
          <input
            v-else
            v-model="pin"
            inputmode="numeric"
            maxlength="4"
            type="password"
            placeholder="本机四位 PIN"
          />
          <button class="green" :disabled="busy">继续</button>
        </form>
        <template v-if="status.initialized">
          <button @click="pass()">使用通行密钥登录</button>
          <div class="row">
            <button v-if="action !== 'login'" @click="action = 'login'">密码登录</button
            ><button @click="action = 'join'">加入家庭</button
            ><button @click="action = 'recover'">忘记密码</button>
          </div>
        </template>
      </section>
      <section v-else-if="recovery" class="box login">
        <h2>请保存一次性恢复码</h2>
        <p>忘记密码时可用它重设。请保存在孩子无法访问的位置。</p>
        <code>{{ recovery }}</code><button class="green" @click="recovery = ''">我已保存</button>
      </section>
      <template v-else>
        <div class="line heading">
          <h1>{{ ['我的家庭', '孩子档案', '成长报告', '设备管理', '家庭设置'][tab] }}</h1>
          <span>{{ user.name }} · {{ admin ? '管理员' : '家长' }}</span>
        </div>
        <div class="row" v-if="!active.length && tab === 0">
          <button class="green" @click="edit()">添加第一个孩子</button
          ><button v-if="local.length" @click="switchTab(1)">导入本机档案</button>
        </div>
        <template v-if="tab === 0">
          <div class="hero">
            <div>
              <small>今日游玩</small>
              <h2>{{ Math.floor(active.reduce((n, p) => n + used(p.id), 0) / 60) }} 分钟</h2>
            </div>
            <div>
              <small>孩子</small>
              <h2>{{ active.length }} 位</h2>
            </div>
            <div>
              <small>在线设备</small>
              <h2>{{ dashboard.devices.filter(online).length }} 台</h2>
            </div>
          </div>
          <div class="row">
            <button @click="mutate('pause-all', { paused: true })">暂停全部</button
            ><button @click="mutate('pause-all', { paused: false })">全部恢复</button
            ><button @click="switchTab(3)">添加设备</button>
          </div>
          <div class="grid">
            <section v-for="p in active" :key="p.id" class="box">
              <div class="line">
                <div class="row">
                  <Animal :kind="p.avatar" />
                  <h2>{{ p.name }}</h2>
                </div>
                <span>{{ p.blocked ? '已暂停' : devices(p.id).length ? '🟢 在线' : '离线' }}</span>
              </div>
              <p v-for="d in devices(p.id)" :key="d.id">
                {{ d.name }} · {{ d.paused ? '设备暂停' : gameName(d.game) || '空闲' }}
              </p>
              <div class="line">
                <b>已玩 {{ Math.floor(used(p.id) / 60) }} 分钟</b
                ><span>还剩 {{ remaining(p) }} 分钟</span>
              </div>
              <progress :max="used(p.id) + remaining(p) * 60 || 1" :value="used(p.id)" />
              <div class="row">
                <button class="green" @click="mutate('pause', { id: p.id, paused: !p.blocked })">
                  {{ p.blocked ? '恢复游戏' : '暂停游戏' }}
                </button>
                <button
                  v-for="n in [5, 10, 15]"
                  :key="n"
                  @click="mutate('bonus', { id: p.id, amount: n }, '已奖励 ' + n + ' 分钟')"
                >
                  +{{ n }} 分
                </button>
              </div>
              <div class="line">
                <button @click="mutate('stars', { id: p.id, amount: 1 }, '已奖励一颗星')">
                  ⭐ {{ p.stars }} · 奖励一颗</button
                ><button @click="edit(p)">管理 ›</button>
              </div>
            </section>
          </div>
          <section class="box">
            <h3>最近奖励与兑换</h3>
            <p
              v-for="e in dashboard.events
                .filter((e: any) => ['bonus', 'badge', 'star', 'buy'].includes(e.kind))
                .slice(0, 8)"
              :key="e.id"
            >
              {{ children.find((p) => p.id === e.child)?.name }} · {{ e.kind === 'buy' ? '兑换 ' : ''
              }}{{ e.label }} · {{ e.amount }}{{ e.kind === 'bonus' ? ' 分钟' : ' ⭐' }} ·
              {{ when(e.time) }}
            </p>
          </section>
        </template>
        <template v-if="tab === 1">
          <ChildEditor v-if="editing" :child="editing" @save="saveChild" @close="editing = undefined" />
          <template v-else>
            <button class="green" @click="editing = defaults()">＋ 添加孩子</button>
            <section v-for="p in children" :key="p.id" class="box">
              <div class="line">
                <div class="row">
                  <Animal :kind="p.avatar" /><b>{{ p.name }} · {{ p.archived ? '已归档' : p.age }}</b>
                </div>
                <button v-if="!p.archived" @click="editing = structuredCloneSafe(p)">编辑</button>
              </div>
              <details>
                <summary>游戏进度和存档</summary>
                <p
                  v-for="s in dashboard.progress.filter(
                    (s: any) => s.child === p.id && slotInfo.has(s.slot),
                  )"
                  :key="s.slot"
                >
                  {{ progressLabel(s.slot) }} · {{ s.value ?? '已存档' }} ·
                  {{ when(s.updated) }}
                </p>
                <div class="row">
                  <button
                    v-for="g in games
                      .filter((game) => Object.keys(game.slots).length)
                      .map((game) => game.id)"
                    :key="g"
                    @click="confirmAction('reset', { id: p.id, game: g }, '重置该游戏所有难度的存档？')"
                  >
                    重置{{ gameName(g) }}
                  </button>
                </div>
              </details>
              <div class="row">
                <button
                  @click="
                    confirmAction(
                      'archive',
                      { id: p.id, archived: !p.archived },
                      p.archived ? '恢复档案？' : '归档后暂时无法游玩，继续吗？',
                    )
                  "
                >
                  {{ p.archived ? '恢复' : '归档' }}
                </button>
                <details v-if="admin && p.archived">
                  <summary>永久删除</summary>
                  <input type="password" v-model="adminPassword" placeholder="管理员密码" /><button
                    @click="remove(p)"
                  >
                    确认删除
                  </button>
                </details>
              </div>
            </section>
            <section v-if="local.length" class="box">
              <h3>从本机导入旧档案</h3>
              <p>先备份到本机。合并时保留云端规则和已有进度，时长按设备合计。</p>
              <button v-for="p in local" :key="p.id" @click="migrate(p)">
                导入 {{ p.name }} · {{ p.minutes }} 分钟/天
              </button>
            </section>
          </template></template
        >
        <Report
          v-if="tab === 2"
          :children="children"
          :data="dashboard"
          v-model:start="start"
          v-model:end="end"
        />
        <Devices
          v-if="tab === 3"
          v-model:binding="binding"
          v-model:notice="notice"
          :dashboard="dashboard"
          :children="children"
          :pair-code="pairCode"
          :qr="qr"
          :busy="busy"
          :perform="perform"
          :mutate="mutate"
          :confirmAction="confirmAction"
          :online="online"
          :when="when"
        />
        <template v-if="tab === 4">
          <section class="box">
            <h3>登录与安全</h3>
            <p>空闲 10 分钟锁定。共 {{ dashboard.pass }} 个通行密钥。</p>
            <div class="row">
              <input
                v-model="pin"
                type="password"
                inputmode="numeric"
                maxlength="4"
                placeholder="本机四位 PIN"
              /><button @click="mutate('pin', { pin })">设置快捷解锁</button>
            </div>
            <div class="row">
              <button @click="pass(true)">添加通行密钥</button
              ><button
                v-if="dashboard.pass"
                @click="confirmAction('remove-pass', {}, '移除本账号所有通行密钥？')"
              >
                移除通行密钥</button
              ><button @click="lock(true)">退出登录</button>
            </div>
          </section>
          <section class="box">
            <h3>家庭成员</h3>
            <div class="line" v-for="u in dashboard.users" :key="u.id">
              <span>{{ u.name }} · {{ u.role === 'admin' ? '管理员' : '家长' }}</span
              ><button
                v-if="admin && u.role === 'parent'"
                @click="confirmAction('remove-user', { id: u.id }, '移除此家长？')"
              >
                移除
              </button>
            </div>
            <button v-if="admin" @click="mutate('invite', {}, '')">邀请家长</button>
            <p v-if="invite">在登录页点「加入家庭」，输入 {{ invite }}，24 小时内有效。</p>
          </section>
          <section class="box">
            <h3>星星奖励商城</h3>
            <p>孩子在大厅点击「我的奖励」兑换，由家长线下兑现。</p>
            <div v-for="i in dashboard.shop" :key="i.id" class="line">
              <span>{{ i.name }} · {{ i.cost }} ⭐</span
              ><button @click="mutate('remove-item', { id: i.id })">下架</button>
            </div>
            <div class="row">
              <input placeholder="如 周末野餐" v-model.trim="itemName" /><input
                type="number"
                aria-label="所需星星"
                v-model.number="cost"
              /><button @click="mutate('shop', { name: itemName, cost })">上架</button>
            </div>
          </section>
          <section v-if="admin" class="box">
            <h3>自动备份</h3>
            <p>Mac mini 本地保留最近 30 个日期，最新 {{ dashboard.backups[0] || '尚无' }}。</p>
            <button @click="mutate('backup', {}, '备份完成')">立即备份</button>
            <details>
              <summary>清空家庭数据</summary>
              <p>会保留管理员账号和历史备份。旧设备本地数据需要另行清理。</p>
              <input v-model="clearText" placeholder="输入 清空家庭数据" /><input
                type="password"
                placeholder="管理员密码"
                v-model="adminPassword"
              /><button :disabled="clearText !== '清空家庭数据' || !adminPassword" @click="clearFamily">
                清空家庭数据
              </button>
            </details>
            <details>
              <summary>最近管理记录</summary>
              <p v-for="a in dashboard.audit" :key="a.time">
                {{ when(a.time) }} · {{ a.actor }} · {{ a.action }}
              </p>
            </details>
          </section>
        </template>
        <div class="dock">
          <button v-for="(t, i) in tabs" :key="t" :class="{ sel: tab === i }" @click="switchTab(i)">
            <component :is="icons[i]" />{{ t }}
          </button>
        </div>
      </template>
    </div>
  </div>
</template>
<style src="./parent.css"></style>
