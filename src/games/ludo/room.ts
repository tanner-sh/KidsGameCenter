import { ref } from 'vue'
import type { GameContext, PlayProps } from '../../sdk'
import type { RoomView } from './types'
import type { Setup } from './setup'
import { request } from '../../client'
import { tapSfx } from './sfx'

export function useRoom(
  game: GameContext,
  props: PlayProps,
  setup: Setup,
  callbacks: {
    changed: (next: RoomView, fresh: boolean, replay: boolean) => void
    lost: () => void
    idle: () => void
  },
) {
  const { myShip, theme, level, size, onlineCoop, err, joinCode } = setup
  const roomKey = 'ludo-room:' + game.playerId
  const reconnect = ref(localStorage[roomKey] || '')
  const sending = ref(false)
  let session = 0
  const room = ref<RoomView | null>(null)
  let lastSeq = 0
  let roomPoll: (() => void) | undefined
  function leaveRoom() {
    session++
    sending.value = false
    if (room.value) {
      const code = room.value.code
      reconnect.value = localStorage[roomKey] = ''
      room.value = null
      stopRoomSync()
      void request('ludo', { action: 'leave', code }).catch(() => {})
    }
  }
  function applyRoom(next: RoomView) {
    if (game.signal.aborted || next.seq <= lastSeq || (room.value && next.code !== room.value.code))
      return
    const fresh = room.value?.roundId !== next.roundId
    const replay = !fresh && next.seq === lastSeq + 1 && next.events?.length
    room.value = next
    reconnect.value = localStorage[roomKey] = next.code
    lastSeq = next.seq
    callbacks.changed(next, fresh, Boolean(replay))
  }
  let fetching = false
  async function fetchRoom() {
    if (!room.value || fetching || props.paused || game.signal.aborted) return
    fetching = true
    const id = session
    try {
      const r = (await request('ludo', { action: 'state', code: room.value.code })) as RoomView
      if (id !== session) return
      err.value = ''
      applyRoom(r)
    } catch (e: any) {
      if (id !== session || game.signal.aborted) return
      if (e.status === 404 || e.status === 403) {
        callbacks.lost()
        err.value = e.message
      } else err.value = '正在找回棋盘…'
    } finally {
      fetching = false
    }
  }
  function startRoomSync() {
    stopRoomSync()
    roomPoll = game.clock.every(() => {
      void fetchRoom()
    }, 2500)
  }

  function stopRoomSync() {
    roomPoll?.()
    roomPoll = undefined
  }

  async function createRoom() {
    tapSfx()
    err.value = ''
    if (sending.value || props.paused) return
    const id = session
    sending.value = true
    try {
      const r = (await request('ludo', {
        action: 'create',
        name: game.playerName,
        avatar: game.avatar,
        ship: myShip.value,
        theme: theme.value,
        level: level.value,
        size: size.value,
        mode: onlineCoop.value || !game.competition ? 'coop' : 'race',
      })) as RoomView
      if (id !== session || game.signal.aborted) return
      lastSeq = 0
      applyRoom(r)
      startRoomSync()
    } catch (e: any) {
      err.value = e.message || '创建房间失败'
    } finally {
      if (id === session) sending.value = false
    }
  }

  async function joinRoom() {
    tapSfx()
    err.value = ''
    const code = joinCode.value.replace(/\D/g, '').slice(0, 4)
    if (code.length !== 4) {
      err.value = '请输入 4 位数字房间号'
      return
    }
    if (sending.value || props.paused) return
    const id = session
    sending.value = true
    try {
      const r = (await request('ludo', {
        action: 'join',
        code,
        name: game.playerName,
        avatar: game.avatar,
        ship: myShip.value,
      })) as RoomView
      if (id !== session || game.signal.aborted) return
      lastSeq = 0
      applyRoom(r)
      startRoomSync()
    } catch (e: any) {
      if (e.status === 404 || e.status === 403 || e.message?.includes('已经开始'))
        reconnect.value = localStorage[roomKey] = ''
      err.value = e.message || '加入房间失败'
    } finally {
      if (id === session) sending.value = false
    }
  }

  async function roomAction(action: string, extra: Record<string, unknown> = {}) {
    if (!room.value) return
    tapSfx()
    err.value = ''
    if (sending.value || props.paused) return
    const id = session
    sending.value = true
    try {
      const r = (await request('ludo', {
        action,
        code: room.value.code,
        seq: room.value.seq,
        roundId: room.value.roundId,
        ...extra,
      })) as RoomView
      if (id === session && !game.signal.aborted) applyRoom(r)
    } catch (e: any) {
      if (id === session) {
        err.value = e.status ? e.message : '正在找回棋盘…'
        if (!e.status) void fetchRoom()
      }
    } finally {
      if (id === session && !game.signal.aborted) {
        sending.value = false
        callbacks.idle()
      }
    }
  }

  function onWs(e: Event) {
    const detail = (e as CustomEvent<string>).detail
    if (room.value && detail === 'ludo:' + room.value.code) void fetchRoom()
  }

  window.addEventListener('forest-ws', onWs, { signal: game.signal })
  game.own(stopRoomSync)
  return { room, sending, reconnect, fetchRoom, roomAction, createRoom, joinRoom, leaveRoom }
}
