import { WebGLRenderer } from 'three'
import type { GameContext } from '../runtime/context'
export function renderer3D(ctx: GameContext, canvas: HTMLCanvasElement, fallback: () => void) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: ctx.loop.tier > 0 })
  renderer.setPixelRatio(ctx.loop.ratio)
  canvas.addEventListener('webglcontextlost', fallback, { signal: ctx.signal })
  ctx.own(() => {
    renderer.dispose()
    renderer.forceContextLoss()
  })
  return renderer
}
