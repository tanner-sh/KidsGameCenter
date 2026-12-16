// Pixi's polyfills avoid runtime code generation under the application CSP.
import 'pixi.js/unsafe-eval'
import { WebGLRenderer, Container, Sprite, Texture } from 'pixi.js'
import type { GameContext } from '../runtime/context'
import { surface } from './canvas'

export function texture(size: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas')
  draw(surface(el, size, size))
  return el
}
export async function svgTexture(svg: SVGSVGElement) {
  const image = new Image()
  image.src =
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
  await image.decode()
  return texture(256, (c) => c.drawImage(image, 0, 0, 256, 256))
}
// Pool sprites and reuse textures. The same draw list also works without WebGL.
export async function scene(game: GameContext, el: HTMLElement, redraw?: () => void) {
  let canvas = document.createElement('canvas')
  let renderer: WebGLRenderer | undefined
  const root = new Container(),
    pool: Sprite[] = [],
    textures = new Map<HTMLCanvasElement, Texture>()
  let used = 0,
    w = 0,
    h = 0,
    dpr = 0,
    c: CanvasRenderingContext2D | undefined
  const mount = () => {
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
    canvas.dataset.renderer = renderer ? 'pixi' : 'canvas'
    el.prepend(canvas)
  }
  function dispose() {
    root.destroy({ children: true })
    for (const t of textures.values()) t.destroy(true)
    textures.clear()
    renderer?.destroy()
    canvas.remove()
  }
  try {
    const gl = new WebGLRenderer()
    await gl.init({ canvas, backgroundAlpha: 0, manageImports: false })
    renderer = gl
  } catch {
    canvas = document.createElement('canvas')
  }
  game.own(dispose)
  game.signal.throwIfAborted()
  mount()
  canvas.addEventListener(
    'webglcontextlost',
    () => {
      const old = renderer
      renderer = undefined
      canvas.remove()
      canvas = document.createElement('canvas')
      mount()
      old?.destroy()
      redraw?.()
    },
    { signal: game.signal },
  )
  return {
    begin(width: number, height: number) {
      used = 0
      const scale = (game.loop.ratio * el.clientHeight) / height
      if (renderer) {
        if (w !== width || h !== height || dpr !== scale) {
          w = width
          h = height
          dpr = scale
          renderer.resize(w, h, dpr)
        }
      } else {
        c = surface(canvas, width, height, scale)
        c.clearRect(0, 0, width, height)
      }
    },
    sprite(source: HTMLCanvasElement, x: number, y: number, size: number, angle = 0, alpha = 1) {
      if (c) {
        c.save()
        c.translate(x, y)
        c.rotate((angle * Math.PI) / 180)
        c.globalAlpha = alpha
        c.drawImage(source, -size / 2, -size / 2, size, size)
        c.restore()
        return
      }
      let t = textures.get(source)
      if (!t) {
        t = Texture.from(source, true)
        textures.set(source, t)
      }
      if (!pool[used]) {
        const sprite = new Sprite(t)
        sprite.anchor.set(0.5)
        pool.push(root.addChild(sprite))
      }
      const sprite = pool[used++]
      sprite.visible = true
      sprite.texture = t
      sprite.position.set(x, y)
      sprite.width = sprite.height = size
      sprite.angle = angle
      sprite.alpha = alpha
    },
    end() {
      for (let i = used; i < pool.length; i++) pool[i].visible = false
      renderer?.render(root)
    },
  }
}
