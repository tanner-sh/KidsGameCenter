import { randomInt, randomUUID } from 'node:crypto'
import { check } from './auth.mjs'
import * as L from '../shared/ludo.mjs'

const rooms = new Map()
const TTL = 30 * 60 * 1000
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n)

setInterval(() => {
  const now = Date.now()
  for (const [code, room] of rooms) if (now - room.updated > TTL) rooms.delete(code)
}, 60000).unref()

function newCode() {
  for (let i = 0; i < 40; i++) {
    const code = String(randomInt(1000, 10000))
    if (!rooms.has(code)) return code
  }
  throw Object.assign(Error('房间已满，请稍后再试'), { status: 503 })
}

function view(room, did) {
  return {
    code: room.code,
    host: room.host === did,
    level: room.level,
    mode: room.mode,
    theme: room.theme || 'cosmos',
    status: room.status,
    seq: room.seq,
    events: room.events,
    members: room.members.map((m, index) => ({
      index,
      name: m.name,
      avatar: m.avatar,
      ship: m.ship || L.SHIPS[index % L.SHIPS.length],
      ai: m.ai,
      mine: !m.ai && m.did === did,
    })),
    mySeats: room.members.flatMap((m, i) => (!m.ai && m.did === did ? [i] : [])),
    state: room.state,
  }
}

export function ludo(b, c, push) {
  check(!!c.device, '设备未授权', 401)
  const did = c.did
  const action = b?.action
  const now = Date.now()

  if (action === 'create') {
    check(rooms.size < 100, '房间过多，请稍后再试', 503)
    const code = newCode()
    const level = [1, 2].includes(b.level) ? b.level : 1
    const mode = b.mode === 'coop' ? 'coop' : 'race'
    const name = clean(b.name, 12) || '小宇航员'
    const avatar = clean(b.avatar, 12) || 'fox'
    const ship = L.SHIPS.includes(b.ship) ? b.ship : 'rocket'
    const theme = L.THEMES.includes(b.theme) ? b.theme : 'cosmos'
    const room = {
      code,
      host: did,
      level,
      mode,
      theme,
      status: 'waiting',
      seq: 1,
      events: [],
      updated: now,
      members: [{ id: randomUUID(), did, name, avatar, ship, ai: 0 }],
      state: null,
    }
    rooms.set(code, room)
    return view(room, did)
  }

  const code = String(b?.code ?? '').trim()
  check(/^\d{4}$/.test(code), '请输入 4 位房间号')
  const room = rooms.get(code)
  check(!!room, '房间不存在或已结束', 404)
  room.updated = now

  if (action === 'state') return view(room, did)

  if (action === 'join') {
    const name = clean(b.name, 12) || '小伙伴'
    const avatar = clean(b.avatar, 12) || 'bunny'
    const ship = L.SHIPS.includes(b.ship) ? b.ship : L.SHIPS[room.members.length % L.SHIPS.length]
    const existing = room.members.find((m) => !m.ai && m.did === did)
    if (existing) {
      if (room.status === 'waiting') {
        existing.name = name
        existing.avatar = avatar
        existing.ship = ship
      }
      return view(room, did)
    }
    check(room.status === 'waiting', '游戏已经开始啦')
    check(room.members.length < 4, '房间已经满员啦')
    room.members.push({ id: randomUUID(), did, name, avatar, ship, ai: 0 })
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'addAi') {
    check(room.host === did, '只有房主可以添加电脑')
    check(room.status === 'waiting', '游戏已经开始')
    check(room.members.length < 4, '最多 4 名玩家')
    const bots = [
      ['太空熊', 'bear'],
      ['月兔号', 'bunny'],
      ['星际猫', 'cat'],
      ['小熊猫', 'panda'],
    ]
    const [name, avatar] = bots[room.members.length % bots.length]
    room.members.push({ id: randomUUID(), did: '', name, avatar, ai: room.level === 1 ? 1 : 2 })
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'removeSeat') {
    check(room.host === did, '只有房主可以移除玩家')
    check(room.status === 'waiting', '游戏已经开始')
    const idx = b.index
    check(Number.isInteger(idx) && idx > 0 && idx < room.members.length, '无法移除该座位')
    room.members.splice(idx, 1)
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'config') {
    check(room.host === did, '只有房主可以修改设置')
    check(room.status === 'waiting', '游戏已经开始')
    if ([1, 2].includes(b.level)) room.level = b.level
    if (b.mode === 'race' || b.mode === 'coop') room.mode = b.mode
    if (L.THEMES.includes(b.theme)) room.theme = b.theme
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'start') {
    check(room.host === did, '只有房主可以开始游戏')
    check(room.status === 'waiting', '游戏已经开始')
    if (room.members.length < 2) {
      room.members.push({
        id: randomUUID(),
        did: '',
        name: '太空熊',
        avatar: 'bear',
        ship: 'ufo',
        ai: room.level === 1 ? 1 : 2,
      })
    }
    room.state = L.create({
      level: room.level,
      mode: room.mode,
      theme: room.theme,
      players: room.members.map((m) => ({ name: m.name, avatar: m.avatar, ship: m.ship, ai: m.ai })),
    })
    room.status = 'playing'
    room.events = []
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'restart') {
    check(room.host === did, '只有房主可以再来一局')
    check(room.status === 'playing', '游戏尚未开始')
    room.state = L.create({
      level: room.level,
      mode: room.mode,
      theme: room.theme,
      players: room.members.map((m) => ({ name: m.name, avatar: m.avatar, ship: m.ship, ai: m.ai })),
    })
    room.events = []
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'boost') {
    check(room.status === 'playing' && room.state, '游戏尚未开始')
    const seat = room.members[room.state.turn]
    check(seat && !seat.ai && seat.did === did, '还没轮到你哦')
    room.events = L.useBoost(room.state)
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'roll') {
    check(room.status === 'playing' && room.state, '游戏尚未开始')
    const seat = room.members[room.state.turn]
    check(seat && !seat.ai && seat.did === did, '还没轮到你哦')
    check(room.state.phase === 'roll', '现在不能掷骰子')
    room.events = L.rollDice(room.state)
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'move') {
    check(room.status === 'playing' && room.state, '游戏尚未开始')
    const seat = room.members[room.state.turn]
    check(seat && !seat.ai && seat.did === did, '还没轮到你哦')
    check(room.state.phase === 'move', '现在不能走棋')
    check(Number.isInteger(b.plane), '请选择飞船')
    room.events = L.move(room.state, b.plane)
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'aiStep') {
    check(room.status === 'playing' && room.state && room.state.phase !== 'done', '游戏已结束')
    const seat = room.members[room.state.turn]
    check(seat && seat.ai > 0, '当前不是电脑回合')
    // 幂等检查：避免多个客户端同时触发电脑走两步
    if (Number.isInteger(b.seq) && b.seq !== room.seq) return view(room, did)
    room.events = L.autoStep(room.state)
    room.seq++
    push('ludo:' + code)
    return view(room, did)
  }

  if (action === 'leave') {
    const idx = room.members.findIndex((m) => !m.ai && m.did === did)
    if (idx !== -1) {
      if (room.status === 'waiting') {
        room.members.splice(idx, 1)
        const nextHuman = room.members.find((m) => !m.ai)
        if (!nextHuman) rooms.delete(code)
        else {
          if (room.host === did) room.host = nextHuman.did
          room.seq++
          push('ludo:' + code)
        }
      } else {
        // 对局中离开转为电脑托管，不打断其他人
        room.members[idx].ai = room.level === 1 ? 1 : 2
        room.members[idx].did = ''
        if (room.state?.players[idx]) room.state.players[idx].ai = room.members[idx].ai
        const nextHuman = room.members.find((m) => !m.ai)
        if (!nextHuman) rooms.delete(code)
        else {
          if (room.host === did) room.host = nextHuman.did
          room.seq++
          push('ludo:' + code)
        }
      }
    }
    return { ok: true }
  }

  check(false, '未知操作')
}
