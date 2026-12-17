import { changeRoom } from './rooms.mjs'
import { randomUUID } from 'node:crypto'
import { one } from './store.mjs'
import { check } from './auth.mjs'
import * as L from '../shared/ludo.mjs'

const startedAt = Date.now()
const clean = (s, n) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, n)

function view(room, did) {
  return {
    code: room.code,
    roundId: room.roundId,
    size: room.size,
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
  const child = c.device.mode === 'shared' ? c.device.active : c.device.child
  check(
    child && !c.device.paused && one('SELECT 1 FROM children WHERE id=? AND archived=0', child),
    '请先选择档案',
    403,
  )
  return changeRoom(b, push, (room, now) => applyAction(b, c, child, room, now))
}

function applyAction(b, c, child, room, now) {
  const did = c.did + ':' + child
  const allowed = (id) =>
    JSON.parse(one('SELECT settings FROM children WHERE id=?', id)?.settings || '{}').options?.ludo
      ?.competition !== false
  const raceOK = () => check(allowed(child), '家长已关闭竞赛，请选择合作模式')

  const action = b?.action
  const { code } = room

  if (action === 'create') {
    const level = [1, 2].includes(b.level) ? b.level : 1
    const mode = b.mode === 'coop' ? 'coop' : 'race'
    if (mode === 'race') raceOK()
    const name = clean(b.name, 12) || '小宇航员'
    const avatar = clean(b.avatar, 12) || 'fox'
    const ship = L.SHIPS.includes(b.ship) ? b.ship : 'rocket'
    const theme = L.THEMES.includes(b.theme) ? b.theme : 'cosmos'
    Object.assign(room, {
      code,
      host: did,
      size: [1, 2, 4].includes(b.size) ? b.size : L.LEVELS[level].planes,
      level,
      mode,
      theme,
      status: 'waiting',
      seq: 1,
      events: [],
      members: [{ id: randomUUID(), did, child, last: now, name, avatar, ship, ai: 0 }],
      state: null,
    })
    return view(room, did)
  }

  const member = room.members.find((m) => m.did === did)
  check(action === 'join' || !!member, '座位已交给太空伙伴', 403)
  if (member) {
    member.last = now
    // A live peer can take over the host duties after the grace period.
    const absent = room.members.filter((m) => !m.ai && now - Math.max(m.last, startedAt) > 45000)
    if (absent.length) {
      if (room.status === 'waiting') room.members = room.members.filter((m) => !absent.includes(m))
      else
        for (const m of absent) {
          m.ai = room.level
          m.did = ''
          room.state.players[room.members.indexOf(m)].ai = m.ai
        }
      if (!room.members.some((m) => m.did === room.host)) room.host = room.members.find((m) => !m.ai).did
      room.events = []
      room.seq++
    }
  }
  if (action !== 'leave' && action !== 'state' && action !== 'join') {
    if ((b.seq !== undefined && b.seq !== room.seq) || (b.roundId && b.roundId !== room.roundId))
      return view(room, did)
  }

  if (action === 'state') return view(room, did)

  if (action === 'join') {
    if (room.mode === 'race') raceOK()
    const name = clean(b.name, 12) || '小伙伴'
    const avatar = clean(b.avatar, 12) || 'bunny'
    const ship = L.SHIPS.includes(b.ship) ? b.ship : L.SHIPS[room.members.length % L.SHIPS.length]
    const existing = room.members.find((m) => !m.ai && m.did === did)
    if (existing) {
      if (room.status === 'waiting') {
        existing.name = name
        existing.avatar = avatar
        existing.ship = ship
        room.seq++
      }
      return view(room, did)
    }
    check(room.status === 'waiting', '游戏已经开始啦')
    check(room.members.length < 4, '房间已经满员啦')
    room.members.push({ id: randomUUID(), did, child, last: now, name, avatar, ship, ai: 0 })
    room.seq++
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
    return view(room, did)
  }

  if (action === 'removeSeat') {
    check(room.host === did, '只有房主可以移除玩家')
    check(room.status === 'waiting', '游戏已经开始')
    const idx = b.index
    check(Number.isInteger(idx) && idx > 0 && idx < room.members.length, '无法移除该座位')
    room.members.splice(idx, 1)
    room.seq++
    return view(room, did)
  }

  if (action === 'config') {
    check(room.host === did, '只有房主可以修改设置')
    check(room.status === 'waiting', '游戏已经开始')
    if ([1, 2].includes(b.level)) room.level = b.level
    if (b.mode === 'race')
      check(
        room.members.every((m) => m.ai || allowed(m.child)),
        '有小伙伴只能参加合作模式',
      )
    if ([1, 2, 4].includes(b.size)) room.size = b.size
    if (b.mode === 'race' || b.mode === 'coop') room.mode = b.mode
    if (L.THEMES.includes(b.theme)) room.theme = b.theme
    room.seq++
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
    if (room.mode === 'race')
      check(
        room.members.every((m) => m.ai || allowed(m.child)),
        '有小伙伴只能参加合作模式',
      )
    room.roundId = randomUUID()
    room.state = L.create({
      size: room.size,
      level: room.level,
      mode: room.mode,
      theme: room.theme,
      players: room.members.map((m) => ({ name: m.name, avatar: m.avatar, ship: m.ship, ai: m.ai })),
    })
    room.status = 'playing'
    room.events = []
    room.seq++
    return view(room, did)
  }

  if (action === 'restart') {
    check(room.host === did, '只有房主可以再来一局')
    check(room.status === 'playing', '游戏尚未开始')
    if (room.mode === 'race')
      check(
        room.members.every((m) => m.ai || allowed(m.child)),
        '有小伙伴只能参加合作模式',
      )
    room.roundId = randomUUID()
    room.state = L.create({
      size: room.size,
      level: room.level,
      mode: room.mode,
      theme: room.theme,
      players: room.members.map((m) => ({ name: m.name, avatar: m.avatar, ship: m.ship, ai: m.ai })),
    })
    room.events = []
    room.seq++
    return view(room, did)
  }

  if (action === 'boost' || action === 'support') {
    check(room.status === 'playing' && room.state, '游戏尚未开始')
    const seat = room.members[room.state.turn]
    check(seat && !seat.ai && seat.did === did, '还没轮到你哦')
    if (action === 'support') check(Number.isInteger(b.to), '请选择伙伴')
    room.events = action === 'support' ? L.support(room.state, b.to, b.kind) : L.useBoost(room.state)
    room.seq++
    return view(room, did)
  }

  if (action === 'roll') {
    check(room.status === 'playing' && room.state, '游戏尚未开始')
    const seat = room.members[room.state.turn]
    check(seat && !seat.ai && seat.did === did, '还没轮到你哦')
    check(room.state.phase === 'roll', '现在不能掷骰子')
    room.events = L.rollDice(room.state)
    room.seq++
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
    return view(room, did)
  }

  if (action === 'aiStep') {
    check(room.host === did, '仅房主可以推进电脑回合')
    check(room.status === 'playing' && room.state && room.state.phase !== 'done', '游戏已结束')
    const seat = room.members[room.state.turn]
    check(seat && seat.ai > 0, '当前不是电脑回合')
    // 幂等检查：避免多个客户端同时触发电脑走两步
    if (Number.isInteger(b.seq) && b.seq !== room.seq) return view(room, did)
    room.events = L.autoStep(room.state)
    room.seq++
    return view(room, did)
  }

  if (action === 'leave') {
    const idx = room.members.findIndex((m) => !m.ai && m.did === did)
    if (idx !== -1) {
      room.events = []
      if (room.status === 'waiting') {
        room.members.splice(idx, 1)
      } else {
        // 对局中离开转为电脑托管，不打断其他人
        room.members[idx].ai = room.level === 1 ? 1 : 2
        room.members[idx].did = ''
        if (room.state?.players[idx]) room.state.players[idx].ai = room.members[idx].ai
      }
      const nextHuman = room.members.find((m) => !m.ai)
      if (room.host === did && nextHuman) room.host = nextHuman.did
      room.seq++
    }
    return { ok: true }
  }

  check(false, '未知操作')
}
