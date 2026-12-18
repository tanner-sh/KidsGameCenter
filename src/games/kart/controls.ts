import { ref } from 'vue'
import type { GameContext } from '../../sdk'
import type { createPad } from '../../sdk/gamepad'
import { clamp } from './track.ts'

type Pad = ReturnType<typeof createPad>
export function controls(game: GameContext, pad: Pad, cancel: () => void, running: () => boolean) {
  const held = new Set<string>()
  const keyboard = ref(false)
  const steer = ref(0),
    braking = ref(false),
    drift = ref(false)
  let left: { id: number; x: number; y: number; bias: number; ticks: number } | undefined
  let right: number | undefined,
    pending = false,
    tapped = false
  function reset() {
    left = undefined
    right = undefined
    tapped = false
    pending = false
    steer.value = 0
    drift.value = braking.value = false
    held.clear()
    cancel()
  }
  pad.clear = reset
  pad.canBind = () => !left && right === undefined && !held.size
  const accepted = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space', 'KeyX']
  window.addEventListener(
    'keydown',
    (e) => {
      if (!game.active || !running() || !accepted.includes(e.code) || e.altKey || e.metaKey || e.ctrlKey)
        return
      e.preventDefault()
      if (e.repeat) return
      if (pad.state.active) pad.touch()
      keyboard.value = true
      held.add(e.code)
      if (e.code === 'KeyX') pending = true
      if (e.code === 'Space') tapped = true
    },
    { signal: game.signal },
  )
  window.addEventListener('keyup', (e) => held.delete(e.code), { signal: game.signal })
  window.addEventListener(
    'blur',
    () => {
      reset()
      if (running() && game.active) pad.pause()
    },
    { signal: game.signal },
  )
  function pointer(e: PointerEvent) {
    if (!running() || !game.active) return
    const el = e.currentTarget as HTMLElement
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return
      keyboard.value = false
      if (el.dataset.bind === 'steer' && !left) {
        const takeover = pad.state.active
        if (takeover) pad.touch()
        const r = el.getBoundingClientRect()
        const ratio = (e.clientX - r.left) / r.width
        const bias = takeover ? 0 : ratio < 0.3 ? -1 : ratio > 0.7 ? 1 : 0
        left = { id: e.pointerId, x: e.clientX, y: e.clientY, bias, ticks: 0 }
        steer.value = bias
      } else if (el.dataset.bind === 'drift' && right === undefined && !pad.state.active) {
        right = e.pointerId
        drift.value = true
        tapped = true
      } else return
      el.setPointerCapture(e.pointerId)
    } else if (e.type === 'pointermove') {
      if (e.pointerId === left?.id) {
        const dy = e.clientY - left.y
        steer.value = clamp((e.clientX - left.x) / 52 + left.bias, -1, 1)
        braking.value = dy > (braking.value ? 20 : 32)
      }
    } else {
      if (e.pointerId === left?.id) {
        left = undefined
        steer.value = 0
        braking.value = false
        if (e.type !== 'pointerup') cancel()
      }
      if (e.pointerId === right) {
        right = undefined
        drift.value = false
        if (e.type !== 'pointerup') {
          tapped = false
          cancel()
        }
      }
    }
  }
  function sample(manual: boolean) {
    const use = pending,
      tap = tapped
    tapped = false
    pending = false
    if (pad.state.active) return { ...pad.controls, gas: manual ? pad.controls.gas : 1, use, tap }
    // Short edge taps nudge the car. A sustained press reaches full lock in 0.2 s.
    const pressure = left?.bias ? Math.min(1, 0.22 + 0.065 * ++left.ticks) : 1
    return {
      steer: steer.value * pressure || Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')),
      gas: 1,
      brake: braking.value || held.has('ArrowDown') ? 1 : 0,
      drift: drift.value || held.has('Space'),
      use,
      tap,
    }
  }
  const events = {
    pointerdown: pointer,
    pointermove: pointer,
    pointerup: pointer,
    pointercancel: pointer,
    lostpointercapture: pointer,
  }
  return {
    events,
    reset,
    sample,
    tap: () => {
      tapped = true
    },
    steer,
    keyboard,
    braking,
    drift,
    use: () => {
      if (game.active && running()) pending = true
    },
  }
}
