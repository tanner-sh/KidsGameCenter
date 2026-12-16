import * as T from 'three'

export const skins = [
  '#74c935',
  '#ff9513',
  '#ed263a',
  '#ab743b',
  '#ffbe21',
  '#ed2040',
  '#ff9290',
  '#804521',
  '#ffce15',
  '#54ccff',
  '#ba75ff',
  '#ff7092',
  '#4ed6bb',
  '#7b3fb8',
  '#ffe83a',
  '#59606e',
]
export const flesh = [
  '#ff3453',
  '#ff9c10',
  '#fff4cb',
  '#9bdd32',
  '#ffda41',
  '#ff4761',
  '#ffe09f',
  '#fffdec',
  '#ffdf38',
  '#9af7ff',
  '#e3acff',
  '#ffbace',
  '#76ffe9',
  '#d9b3ff',
  '#fff7a8',
  '#9aa2b3',
]
export const powers = ['双倍', '冰冻', '果雨', '加分', '加时']
export type Sprite = {
  x: number
  y: number
  r: number
  type: number
  angle: number
  spin: number
  side: number
}
function paint(i: number, cut: boolean) {
  const el = document.createElement('canvas')
  el.width = 512
  el.height = cut ? 512 : 256
  const c = el.getContext('2d')!
  function oval(x: number, y: number, w: number, h: number, color: string, a = 0) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, w, h, a, 0, Math.PI * 2)
    c.fill()
  }
  c.fillStyle = skins[i]
  c.fillRect(0, 0, 512, el.height)
  if (cut) {
    oval(256, 256, 238, 238, '#fff6c9')
    oval(256, 256, i === 7 ? 222 : 215, i === 7 ? 222 : 215, flesh[i])
    if (i === 1 || i === 5) {
      for (let j = 0; j < 10; j++) {
        c.beginPath()
        c.moveTo(256, 256)
        c.lineTo(256 + 216 * Math.cos(j * 0.628), 256 + 216 * Math.sin(j * 0.628))
        c.lineWidth = i === 1 ? 7 : 2
        c.strokeStyle = '#fff4cbba'
        c.stroke()
      }
    }
    if ([0, 2, 3].includes(i)) {
      const n = [12, 0, 5, 30][i],
        d = [145, 0, 55, 99][i]
      for (let j = 0; j < n; j++) {
        const a = (j * 2 * Math.PI) / n
        oval(
          256 + d * Math.cos(a),
          256 + d * Math.sin(a),
          i === 3 ? 11 : 18,
          i === 3 ? 5 : 10,
          '#482322',
          a,
        )
      }
    }
    if (i === 7 || i === 6 || i === 3 || i === 1 || i === 4)
      oval(
        256,
        256,
        i === 7 ? 154 : 55,
        i === 7 ? 154 : 63,
        i === 6 ? '#ae5228' : i === 7 ? '#e1f4fb' : '#fff6b4',
      )
  } else if (i === 0) {
    for (let x = 0; x < 512; x += 40) {
      c.fillStyle = '#167442'
      c.beginPath()
      for (let y = 0; y < 257; y += 4) c.lineTo(x + 5 * Math.sin(y * 0.09 + x) + 2 * Math.cos(y), y)
      for (let y = 256; y >= 0; y -= 4)
        c.lineTo(x + 17 + 4 * Math.sin(y * 0.09 + x) + 3 * Math.cos(y), y)
      c.fill()
    }
  } else if (i === 4 || i === 5) {
    for (let j = 0; j < 12; j++)
      for (let k = 0; k < 22; k++) {
        const x = k * 25 + 12 * (j % 2),
          y = j * 22
        if (i === 4) {
          oval(x, y, 11, 10, '#ec8819')
          oval(x, y - 2, 8, 7, '#ffdd46')
        } else oval(x, y, 2.7, 5, '#ffe999')
      }
  } else if (i === 6 || i === 2) {
    const g = c.createLinearGradient(0, 0, 0, 256)
    g.addColorStop(0, '#ffbc59')
    g.addColorStop(0.6, skins[i])
    g.addColorStop(1, '#d41442')
    c.fillStyle = g
    c.fillRect(0, 0, 512, 256)
  } else if (i === 13) {
    for (let j = 0; j < 90; j++) oval(Math.random() * 512, Math.random() * 256, 9, 9, '#9660d6aa')
    for (let j = 0; j < 40; j++) oval(Math.random() * 512, Math.random() * 256, 3, 3, '#ffffff55')
  } else if (i === 14) {
    for (let j = 0; j < 900; j++) oval(Math.random() * 512, Math.random() * 256, 1.6, 1.6, '#e0c21866')
  } else if (i === 15) {
    for (let x = 64; x < 512; x += 128) {
      oval(x - 26, 112, 11, 13, 'white')
      oval(x + 26, 112, 11, 13, 'white')
      oval(x - 24, 114, 5, 6, '#222')
      oval(x + 24, 114, 5, 6, '#222')
      c.strokeStyle = '#222'
      c.lineWidth = 6
      c.beginPath()
      c.moveTo(x - 42, 88)
      c.lineTo(x - 12, 100)
      c.moveTo(x + 42, 88)
      c.lineTo(x + 12, 100)
      c.stroke()
      c.beginPath()
      c.arc(x, 172, 16, Math.PI * 1.1, Math.PI * 1.9)
      c.stroke()
    }
  } else if (i >= 8 && i <= 12) {
    c.font = 'bold 74px sans-serif'
    c.fillStyle = 'white'
    for (let x = 0; x < 512; x += 128) c.fillText(['×2', '❄', '✦', '★', '+5'][i - 8], x, 155)
  } else {
    for (let j = 0; j < 2300; j++)
      oval(Math.random() * 512, Math.random() * 256, 1.2, i === 7 ? 8 : 1.4, '#51281136')
  }
  const tex = new T.CanvasTexture(el)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

export function scene(canvas: HTMLCanvasElement) {
  const world = new T.Scene(),
    cam = new T.OrthographicCamera(0, 1, 1, 0, 0.1, 3000)
  cam.position.z = 1500
  const light = new T.DirectionalLight(0xfff6da, 2.35)
  light.position.set(-4, 7, 5)
  world.add(light, new T.HemisphereLight(0xffffff, 0xffd4c5, 1.95))
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  const renderer = gl ? new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true }) : null
  let lost = false
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
  })
  canvas.addEventListener('webglcontextrestored', () => (lost = false))
  const sphere = new T.SphereGeometry(1, 24, 16),
    half = new T.SphereGeometry(1, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    disc = new T.CircleGeometry(1, 28)
  const leaf = new T.MeshPhongMaterial({ color: 0x56b529 }),
    stem = new T.MeshPhongMaterial({ color: 0x864221 })
  const textures = new Map<string, T.CanvasTexture>(),
    mats = new Map<string, T.MeshPhongMaterial>()
  function material(i: number, cut: boolean) {
    const key = i + '-' + cut
    if (!mats.has(key)) {
      const map = paint(i, cut)
      textures.set(key, map)
      mats.set(
        key,
        new T.MeshPhongMaterial({
          map,
          shininess: cut ? 8 : 42,
          specular: i === 3 || i === 7 ? 0x161616 : 0x777777,
        }),
      )
    }
    return mats.get(key)!
  }
  const pool: T.Group[] = []
  function model(i: number, cut: boolean) {
    const group = new T.Group()
    group.add(new T.Mesh(cut ? half : sphere, material(i, false)))
    if (cut) {
      const face = new T.Mesh(disc, material(i, true))
      face.rotation.x = Math.PI / 2
      group.add(face)
    } else if ([1, 2, 4, 5, 6].includes(i)) {
      const twig = new T.Mesh(sphere, stem)
      twig.position.y = 1
      twig.scale.set(0.06, 0.26, 0.06)
      group.add(twig)
      const n = i === 4 ? 7 : i === 5 ? 5 : 1
      for (let j = 0; j < n; j++) {
        const blade = new T.Mesh(sphere, leaf)
        const a = n === 1 ? 1 : (j / (n - 1) - 0.5) * 2.6
        blade.position.set(0.4 * Math.sin(a), 0.93 + 0.4 * Math.cos(a), 0.1)
        blade.rotation.z = -a
        blade.scale.set(0.16, i === 4 ? 0.62 : 0.42, 0.085)
        group.add(blade)
      }
    }
    if (i === 4) group.scale.y = 1.13
    if (i === 5) group.scale.x = 0.9
    if (i === 14) group.scale.x = 1.18
    if (i === 15) group.scale.set(1.1, 0.95, 1)
    return group
  }
  const cache = new Map<string, T.Group>()
  function draw(items: Sprite[], w: number, h: number, ratio: number, fx: CanvasRenderingContext2D) {
    if (!renderer || lost) {
      for (const o of items) {
        fx.save()
        fx.translate(o.x, o.y)
        fx.rotate(o.angle + (o.side < 0 ? Math.PI : 0))
        fx.beginPath()
        fx.arc(0, 0, o.r, o.side ? Math.PI : 0, 2 * Math.PI)
        fx.clip()
        const tex = material(o.type, !!o.side).map!
        fx.drawImage(tex.image as HTMLCanvasElement, -o.r, -o.r, 2 * o.r, 2 * o.r)
        fx.restore()
      }
      return
    }
    if (
      canvas.width !== Math.floor(canvas.clientWidth * ratio) ||
      canvas.height !== Math.floor(canvas.clientHeight * ratio)
    ) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    }
    cam.right = w
    cam.top = h
    cam.updateProjectionMatrix()
    for (const group of pool) group.visible = false
    items.forEach((o, j) => {
      let group = pool[j]
      if (!group) {
        group = pool[j] = new T.Group()
        world.add(group)
      }
      const key = o.type + ':' + !!o.side
      if (group.name !== key) {
        group.clear()
        group.name = key
        if (!cache.has(key)) cache.set(key, model(o.type, !!o.side))
        group.add(cache.get(key)!.clone())
      }
      group.visible = true
      group.position.set(o.x, h - o.y, j * 1.2)
      group.scale.setScalar(o.r)
      group.rotation.set(
        o.side ? -0.86 + 0.22 * Math.sin(o.spin) : 0.15,
        o.side ? 0 : o.spin,
        -o.angle + (o.side < 0 ? Math.PI : 0),
        'ZXY',
      )
    })
    renderer.render(world, cam)
  }
  return {
    draw,
    dispose() {
      for (const obj of [sphere, half, disc, leaf, stem, ...textures.values(), ...mats.values()])
        obj.dispose()
      renderer?.dispose()
      renderer?.forceContextLoss()
    },
  }
}
