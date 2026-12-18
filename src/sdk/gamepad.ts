import { shallowReactive, type InjectionKey } from 'vue'

type Scope = 'lobby' | 'menu' | 'game' | 'off'
export type Button = 'left' | 'right' | 'up' | 'down' | 'confirm' | 'back' | 'use' | 'pause'
export const neutral = { steer: 0, gas: 0, brake: 0, drift: false }
export function stick(raw: number) {
  const v = Math.max(0, (Math.min(1, Math.abs(raw)) - 0.15) / 0.85)
  return Math.sign(raw) * v * (0.65 + 0.35 * v)
}
export function standard(p: Gamepad | null): p is Gamepad {
  return !!p && p.connected && p.mapping === 'standard' && p.axes.length >= 2 && p.buttons.length >= 16
}
export function readPad(p: Gamepad) {
  const b = (n: number) => p.buttons[n].pressed
  const left = b(14),
    right = b(15)
  const keys: Record<Button, boolean> = {
    left: left || p.axes[0] < -0.55,
    right: right || p.axes[0] > 0.55,
    up: b(12) || p.axes[1] < -0.55,
    down: b(13) || p.axes[1] > 0.55,
    confirm: b(0),
    back: b(1),
    use: b(4),
    pause: b(9) || b(3),
  }
  const pedal = (i: number) => Math.min(1, Math.max(0, (p.buttons[i].value - 0.04) / 0.96))
  const controls = {
    steer: left || right ? Number(right) - Number(left) : stick(p.axes[0]),
    gas: pedal(7),
    brake: pedal(6),
    drift: b(0),
  }
  return {
    keys,
    controls,
    centered: !Object.values(keys).some(Boolean) && !controls.steer && !controls.gas && !controls.brake,
  }
}

export function menuAction(container: HTMLElement, key: Button, selector = 'button[data-pad]') {
  const nodes = [...container.querySelectorAll<HTMLButtonElement>(selector)].filter(
    (b) => !b.disabled && b.getClientRects().length,
  )
  if (!nodes.length) return
  const index = nodes.findIndex((b) => b === document.activeElement)
  const preferred = nodes.findIndex((b) => b.hasAttribute('data-default'))
  const at = index >= 0 ? index : Math.max(0, preferred)
  if (key === 'confirm') nodes[at].click()
  else if (key === 'back') nodes.find((b) => b.hasAttribute('data-back'))?.click()
  else if (['left', 'right', 'up', 'down'].includes(key)) {
    const step = key === 'right' || key === 'down' ? 1 : -1
    nodes[(at + nodes.length + step) % nodes.length].focus()
  }
}

// A single owner switches between the lobby, the host's pause dialog and the game.
// Never bind a second pad just because the first device disappeared.
export function createPad(scope: () => Scope, pause: () => void) {
  const state = shallowReactive({
    active: false,
    lost: false,
    waiting: false,
    status: 'none' as 'none' | 'ready' | 'unsupported' | 'blocked',
  })
  let pad: Gamepad | undefined,
    previous: Partial<Record<Button, boolean>> = {},
    frame = 0,
    lastScope: Scope = 'off'
  // A held during a touch handoff or on a second controller isn't a new request to take over.
  const heldA = new Set<number>()
  const reset = () => {
    hub.controls = neutral
    state.waiting = state.active
    hub.clear?.()
    previous = {}
    try {
      void pad?.vibrationActuator?.reset()?.catch(() => {})
    } catch {}
  }
  const hub = {
    state,
    controls: neutral,
    command: undefined as ((key: Button) => void) | undefined,
    clear: undefined as (() => void) | undefined,
    canBind: undefined as (() => boolean) | undefined,
    restart: undefined as (() => void) | undefined,
    pause,
    reset,
    touch() {
      state.active = false
      state.lost = false
      reset()
      pad = undefined
      document.body.classList.remove('using-pad')
    },
    vibrate(duration: number) {
      if (!state.active || scope() !== 'game' || !pad) return
      try {
        void pad.vibrationActuator
          ?.playEffect('dual-rumble', { duration, strongMagnitude: 0.22, weakMagnitude: 0.38 })
          .catch(() => {})
      } catch {}
    },
    mount(signal: AbortSignal) {
      window.addEventListener(
        'gamepaddisconnected',
        (e) => {
          if (pad?.index === e.gamepad.index) disconnect()
        },
        { signal },
      )
      window.addEventListener('gamepadconnected', () => poll(), { signal })
      const run = () => {
        poll()
        frame = requestAnimationFrame(run)
      }
      run()
      signal.addEventListener(
        'abort',
        () => {
          cancelAnimationFrame(frame)
          hub.touch()
        },
        { once: true },
      )
    },
  }
  function disconnect() {
    const lost = state.active && (lastScope === 'game' || lastScope === 'menu')
    hub.touch()
    if (lost) {
      state.lost = true
      pause()
    }
  }
  function route(s: Scope, key: Button) {
    window.dispatchEvent(new Event('forest-pad'))
    if (s === 'game') {
      if (key === 'pause') pause()
      else hub.command?.(key)
    } else if (s === 'lobby') {
      const lobby = document.querySelector<HTMLElement>('.lobby:not([inert])')
      if (lobby) {
        const missions = '[data-pad-game] .missions button'
        const vertical = key === 'up' || key === 'down'
        const onMission = document.activeElement?.matches(missions)
        const row = '[data-pad-game] .modes button, [data-pad-game] .tile'
        menuAction(lobby, key, vertical ? row + ', ' + missions : onMission ? missions : row)
      }
    } else if (s === 'menu') {
      const panel = document.querySelector<HTMLElement>('.game .veil')
      if (panel) menuAction(panel, key === 'pause' ? 'back' : key)
    }
  }
  function poll() {
    const s = scope()
    if (s !== lastScope) {
      reset()
      lastScope = s
    }
    if (s === 'off' || document.hidden) return
    if (!navigator.getGamepads) {
      state.status = 'blocked'
      return
    }
    let all: (Gamepad | null)[] = []
    try {
      all = navigator.getGamepads()
    } catch {
      if (pad) disconnect()
      state.status = 'blocked'
      return
    }
    const available = all.filter(standard)
    const request = !pad && available.find((p) => p.buttons[0].pressed && !heldA.has(p.index))
    heldA.clear()
    for (const p of available) if (p.buttons[0].pressed) heldA.add(p.index)
    state.status = available.length ? 'ready' : all.some(Boolean) ? 'unsupported' : 'none'
    if (pad) {
      const latest = available.find((p) => p.index === pad!.index && p.id === pad!.id)
      if (!latest) {
        disconnect()
        return
      }
      pad = latest
    } else {
      if (!request || (s === 'game' && hub.canBind && !hub.canBind())) return
      pad = request
      state.active = true
      state.lost = false
      document.body.classList.add('using-pad')
      reset()
      const container = document.querySelector<HTMLElement>(
        s === 'lobby' ? '.lobby' : s === 'menu' ? '.game .veil' : '.game-host',
      )
      container?.querySelector<HTMLElement>('[data-default]')?.focus()
      return
    }
    const { keys, controls, centered } = readPad(pad)
    if (state.waiting) {
      if (centered) state.waiting = false
      return
    }
    hub.controls = controls
    const pressed = (Object.keys(keys) as Button[]).filter((k) => keys[k] && !previous[k])
    previous = keys
    const command = (['pause', 'back', 'use', 'confirm'] as const).find((key) => pressed.includes(key))
    if (pressed.length) route(s, command || pressed[0])
  }
  return hub
}
export const padKey: InjectionKey<ReturnType<typeof createPad>> = Symbol('pad')
