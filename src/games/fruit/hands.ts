import { ref, watch, useTemplateRef, type Ref } from 'vue'
import type { GameContext, PlayProps } from '../../sdk'
import { startMusic, stopMusic } from '../../sdk/audio'
import { camera } from './camera'
import type CameraPanel from './CameraPanel.vue'
import type { Point } from './tracking'
import type { Swing } from './missions'
import type { Stroke } from './fx'

export function useHands(
  game: GameContext,
  props: PlayProps,
  {
    gesture,
    state,
    strokes,
    swings,
    move,
    width,
    now,
    onTouch,
  }: {
    gesture: Ref<boolean>
    state: Ref<string>
    strokes: Map<string, Stroke>
    swings: Map<string, Swing>
    move: (id: string, p: Point, moving: boolean) => void
    width: () => number
    now: () => number
    onTouch: (reason: string, wasPlaying: boolean) => void
  },
) {
  const cam = useTemplateRef<InstanceType<typeof CameraPanel>>('cam')
  const cameraStatus = ref(''),
    connected = ref(false),
    handPause = ref(false),
    trackingFrames = ref(0)
  let trackingAge = 0,
    seen = 0,
    stopCamera: (() => void) | undefined
  function disconnect() {
    stopCamera?.()
    stopCamera = undefined
    strokes.clear()
    swings.clear()
    trackingFrames.value = trackingAge = 0
    connected.value = false
  }
  function touch(reason = '') {
    disconnect()
    const wasPlaying = gesture.value && state.value === 'playing'
    if (handPause.value) game.round.resume()
    handPause.value = false
    gesture.value = false
    onTouch(reason, wasPlaying)
    if (state.value === 'playing') startMusic()
  }
  function connect() {
    disconnect()
    if (!gesture.value || props.paused || state.value === 'done') return
    if (!game.cameraAllowed) return touch('家长已关闭摄像头')
    cameraStatus.value = '正在打开摄像头…'
    stopCamera = camera(
      cam.value!.video!,
      (points) => {
        if (!connected.value && state.value === 'ready') game.audio.speak('hands')
        connected.value = true
        trackingFrames.value = points.length ? trackingFrames.value + 1 : 0
        if (points.length) {
          seen = now()
          trackingAge = 0
        }
        cameraStatus.value = points.length ? '已识别 ' + points.length + ' 只手' : '请张开小手'
        for (const id of strokes.keys())
          if (!points.some((p) => 'h' + p.id === id)) {
            strokes.delete(id)
            swings.delete(id)
          }
        points.forEach((p) =>
          move(
            'h' + p.id,
            { x: p.x * width(), y: p.y * 600 },
            p.moving && trackingFrames.value >= 3 && !handPause.value,
          ),
        )
      },
      touch,
    )
  }
  watch(
    () => game.cameraAllowed,
    (v) => {
      if (!v && gesture.value) touch('家长已关闭摄像头')
    },
  )
  game.own(disconnect)
  function resumeHands() {
    if (trackingFrames.value < 3) return
    game.round.resume()
    trackingAge = 0
    handPause.value = false
    swings.clear()
    strokes.clear()
    startMusic()
  }

  function holdForTracking(real: number) {
    if (gesture.value && state.value === 'playing') {
      trackingAge += real
      if (trackingAge > 1.5 && !handPause.value) {
        game.round.suspend()
        handPause.value = true
        strokes.clear()
        swings.clear()
        stopMusic()
      }
      if (handPause.value) return true
    }

    return false
  }
  return {
    connected,
    cameraStatus,
    handPause,
    trackingFrames,
    disconnect,
    connect,
    touch,
    resumeHands,
    holdForTracking,
    seenAt: () => seen,
  }
}
