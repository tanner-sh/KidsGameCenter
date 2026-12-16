import type { Point } from './challenges'
import * as T from 'three'
import { LANE_HALF_W, GUTTER_CENTER_X, HEAD_PIN_Z, PIT_Z, type PhysicsWorld } from './physics'

export type BallSkin = 'cyan' | 'nebula' | 'solar' | 'jade' | 'coral'

export interface AimOverlay {
  visible: boolean
  x: number
  path: Point[]
  trace: Point[]
  targets: number[]
  calm: boolean
  follow: boolean
  focus: boolean
  mint: boolean
  particles: number
  star: boolean
}

export interface BowlingRenderer {
  resize(width: number, height: number, dpr?: number): void
  setSkin(skin: BallSkin): void
  setBumpers(enabled: boolean): void
  flashBumper(side: -1 | 1): void
  burst(x: number, z: number, color?: string, count?: number): void
  render(world: PhysicsWorld, aim: AimOverlay, dt: number): void
  laneWidth(): number
  isWebGL(): boolean
  destroy(): void
}

const SKIN_COLORS: Record<BallSkin, { base: string; stripe: string; glow: number }> = {
  jade: { base: '#00bf83', stripe: '#bcff6a', glow: 0x26ffb7 },
  coral: { base: '#ff4866', stripe: '#ffad75', glow: 0xff4454 },
  cyan: { base: '#0fd8ff', stripe: '#a5fffa', glow: 0x22f2ff },
  nebula: { base: '#a63cff', stripe: '#ff70e4', glow: 0xd058ff },
  solar: { base: '#ff9a1f', stripe: '#fff07c', glow: 0xffc13b },
}

function makeLaneTexture(): T.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 1024
  const g = c.getContext('2d')!

  const bg = g.createLinearGradient(0, 0, 0, 1024)
  bg.addColorStop(0, '#0c1334')
  bg.addColorStop(0.5, '#131d4d')
  bg.addColorStop(1, '#0b102d')
  g.fillStyle = bg
  g.fillRect(0, 0, 512, 1024)

  // 霓虹轨道细线
  for (let i = 1; i < 10; i++) {
    const x = (i / 10) * 512
    g.strokeStyle = i === 5 ? 'rgba(56, 245, 255, 0.22)' : 'rgba(130, 160, 255, 0.09)'
    g.lineWidth = i === 5 ? 3 : 1.5
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, 1024)
    g.stroke()
  }

  // 横向科幻刻度
  for (let y = 64; y < 1024; y += 96) {
    g.strokeStyle = 'rgba(165, 110, 255, 0.14)'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(16, y)
    g.lineTo(496, y)
    g.stroke()
  }

  // 两侧霓虹边缘线
  g.fillStyle = '#22f2ff'
  g.fillRect(0, 0, 14, 1024)
  g.fillRect(498, 0, 14, 1024)

  // 发光瞄准箭头（经典 V 字型）
  const drawChevron = (cx: number, cy: number, size: number, color: string) => {
    g.strokeStyle = color
    g.lineWidth = 6
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(cx - size, cy + size)
    g.lineTo(cx, cy - size * 0.4)
    g.lineTo(cx + size, cy + size)
    g.stroke()
  }
  const chevrons = [
    { x: 256, y: 690, c: '#38f5ff' },
    { x: 186, y: 725, c: '#ff52e5' },
    { x: 326, y: 725, c: '#ff52e5' },
    { x: 116, y: 760, c: '#8b7dff' },
    { x: 396, y: 760, c: '#8b7dff' },
  ]
  for (const ch of chevrons) drawChevron(ch.x, ch.y, 18, ch.c)

  // 发球区犯规线
  g.fillStyle = '#ff4be8'
  g.fillRect(14, 920, 484, 8)

  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeBallTexture(skin: BallSkin): T.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const g = c.getContext('2d')!
  const pal = SKIN_COLORS[skin]

  const grad = g.createLinearGradient(0, 0, 512, 256)
  grad.addColorStop(0, pal.base)
  grad.addColorStop(0.5, '#192259')
  grad.addColorStop(1, pal.base)
  g.fillStyle = grad
  g.fillRect(0, 0, 512, 256)

  // 发光星云旋带
  g.strokeStyle = pal.stripe
  g.lineWidth = 18
  g.beginPath()
  for (let x = 0; x <= 512; x += 8) {
    const y = 128 + Math.sin((x / 512) * Math.PI * 4) * 34
    if (x === 0) g.moveTo(x, y)
    else g.lineTo(x, y)
  }
  g.stroke()

  // 星光斑点
  g.fillStyle = 'rgba(255,255,255,0.75)'
  for (let i = 0; i < 24; i++) {
    const x = (i * 89 + 17) % 512
    const y = (i * 53 + 29) % 256
    g.beginPath()
    g.arc(x, y, 2.5 + (i % 3), 0, Math.PI * 2)
    g.fill()
  }

  // 三个经典指孔
  g.fillStyle = '#090d22'
  for (const [hx, hy, hr] of [
    [236, 92, 13],
    [276, 92, 13],
    [256, 132, 15],
  ]) {
    g.beginPath()
    g.arc(hx, hy, hr, 0, Math.PI * 2)
    g.fill()
  }

  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function makePinTexture(): T.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const g = c.getContext('2d')!

  g.fillStyle = '#eef4ff'
  g.fillRect(0, 0, 256, 256)

  // 颈部双道霓虹环
  g.fillStyle = '#ff3cf7'
  g.fillRect(0, 72, 256, 16)
  g.fillStyle = '#18f0ff'
  g.fillRect(0, 96, 256, 12)

  // 呆萌太空机器人眼罩（正面）
  g.fillStyle = '#121a45'
  g.beginPath()
  g.roundRect(88, 132, 80, 34, 16)
  g.fill()
  g.fillStyle = '#38f5ff'
  g.beginPath()
  g.arc(112, 149, 7, 0, Math.PI * 2)
  g.arc(144, 149, 7, 0, Math.PI * 2)
  g.fill()

  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

interface Spark {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  color: string
}

export function createBowlingRenderer(
  canvas: HTMLCanvasElement,
  initialSkin: BallSkin = 'cyan',
): BowlingRenderer {
  let width = 900
  let height = 600
  let dpr = Math.min(window.devicePixelRatio || 1, 2)
  let webgl = false
  let destroyed = false
  let skin: BallSkin = initialSkin
  let bumpersOn = true
  let bumperFlashL = 0
  let bumperFlashR = 0
  let animTime = 0
  const sparks: Spark[] = []

  // Three.js 对象
  let renderer: T.WebGLRenderer | null = null
  let scene: T.Scene | null = null
  let camera: T.PerspectiveCamera | null = null
  let ballMesh: T.Mesh | null = null
  let ballLight: T.PointLight | null = null
  let bumperLeft: T.Mesh | null = null
  let bumperRight: T.Mesh | null = null
  let pastLine: T.Line | null = null
  let floor: T.MeshStandardMaterial | null = null
  let density = 1
  const markers = new Map<number, T.Mesh>()
  let aimLine: T.Line | null = null
  let aimDot: T.Mesh | null = null
  let planetGroup: T.Group | null = null
  let starField: T.Points | null = null
  let sparkPoints: T.Points | null = null
  let sparkPositions: Float32Array | null = null
  let sparkColors: Float32Array | null = null
  const pinGroups = new Map<number, T.Group>()
  const pinMeshes = new Map<number, T.Mesh>()
  const ballTextures: Partial<Record<BallSkin, T.CanvasTexture>> = {}
  const disposables: { dispose(): void }[] = []

  // 2D 降级绘制上下文（仅在 WebGL 不可用或丢失时创建）
  let fallbackCanvas: HTMLCanvasElement | null = null
  let ctx2d: CanvasRenderingContext2D | null = null

  const MAX_SPARKS = 140

  function ensure2dFallback() {
    webgl = false
    if (!ctx2d) {
      // 如果原 canvas 曾绑定 WebGL，创建兄弟 2D canvas 覆盖在同位置
      ctx2d = canvas.getContext('2d')
      if (!ctx2d && canvas.parentElement) {
        fallbackCanvas = document.createElement('canvas')
        fallbackCanvas.className = canvas.className
        fallbackCanvas.style.cssText =
          'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;'
        canvas.parentElement.appendChild(fallbackCanvas)
        ctx2d = fallbackCanvas.getContext('2d')
      }
    }
    if (fallbackCanvas) {
      fallbackCanvas.width = Math.max(1, Math.round(width * dpr))
      fallbackCanvas.height = Math.max(1, Math.round(height * dpr))
    } else {
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
    }
  }

  function initThree() {
    try {
      renderer = new T.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      })
      renderer.setClearColor(0x06091c, 1)
      renderer.setPixelRatio(dpr)
      renderer.setSize(width, height, false)

      scene = new T.Scene()
      scene.fog = new T.FogExp2(0x06091c, 0.026)

      camera = new T.PerspectiveCamera(44, width / Math.max(1, height), 0.1, 80)
      camera.position.set(0, 2.05, 3.55)
      camera.lookAt(0, 0.22, -7.2)

      // 霓虹灯光体系
      const hemi = new T.HemisphereLight(0x88d8ff, 0x25144a, 1.3)
      scene.add(hemi)
      const dir = new T.DirectionalLight(0xffffff, 1.1)
      dir.position.set(2.5, 6.5, 3)
      scene.add(dir)
      const backGlow = new T.PointLight(0xff42ec, 2.6, 18)
      backGlow.position.set(0, 2.2, -HEAD_PIN_Z - 1.2)
      scene.add(backGlow)
      ballLight = new T.PointLight(SKIN_COLORS[skin].glow, 1.9, 5)
      ballLight.position.set(0, 0.5, -0.4)
      scene.add(ballLight)

      // 星空粒子
      const starCount = 340
      const starPos = new Float32Array(starCount * 3)
      const starCol = new Float32Array(starCount * 3)
      const palette = [
        new T.Color(0x66f7ff),
        new T.Color(0xff77f5),
        new T.Color(0xffe072),
        new T.Color(0xffffff),
      ]
      for (let i = 0; i < starCount; i++) {
        starPos[i * 3] = (Math.random() - 0.5) * 34
        starPos[i * 3 + 1] = 1.2 + Math.random() * 14
        starPos[i * 3 + 2] = -Math.random() * 34 + 3
        const col = palette[i % palette.length]
        starCol[i * 3] = col.r
        starCol[i * 3 + 1] = col.g
        starCol[i * 3 + 2] = col.b
      }
      const starGeo = new T.BufferGeometry()
      starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3))
      starGeo.setAttribute('color', new T.BufferAttribute(starCol, 3))
      const starMat = new T.PointsMaterial({
        size: 0.14,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
      })
      starField = new T.Points(starGeo, starMat)
      scene.add(starField)
      disposables.push(starGeo, starMat)

      // 远景发光土星
      planetGroup = new T.Group()
      planetGroup.position.set(2.8, 3.9, -19)
      const pGeo = new T.SphereGeometry(1.15, 24, 24)
      const pMat = new T.MeshStandardMaterial({
        color: 0x6f3cff,
        emissive: 0x3b1899,
        roughness: 0.4,
      })
      const planet = new T.Mesh(pGeo, pMat)
      const rGeo = new T.TorusGeometry(1.85, 0.11, 10, 48)
      const rMat = new T.MeshBasicMaterial({ color: 0x38f5ff, transparent: true, opacity: 0.72 })
      const ring = new T.Mesh(rGeo, rMat)
      ring.rotation.x = Math.PI * 0.42
      ring.rotation.y = 0.28
      planetGroup.add(planet, ring)
      scene.add(planetGroup)
      disposables.push(pGeo, pMat, rGeo, rMat)

      // 3D 发光球道
      const laneLen = PIT_Z + 1.4
      const laneTex = makeLaneTexture()
      const laneGeo = new T.BoxGeometry(LANE_HALF_W * 2, 0.14, laneLen)
      const laneMat = new T.MeshStandardMaterial({
        map: laneTex,
        roughness: 0.25,
        metalness: 0.18,
      })
      floor = laneMat
      const laneMesh = new T.Mesh(laneGeo, laneMat)
      laneMesh.position.set(0, -0.07, -laneLen / 2 + 0.8)
      scene.add(laneMesh)
      disposables.push(laneTex, laneGeo, laneMat)

      // 左右星际沟槽
      const gutterGeo = new T.BoxGeometry(0.24, 0.08, laneLen)
      const gutterMat = new T.MeshStandardMaterial({
        color: 0x070a1c,
        emissive: 0x160f3a,
        roughness: 0.5,
      })
      for (const side of [-1, 1]) {
        const gm = new T.Mesh(gutterGeo, gutterMat)
        gm.position.set(side * GUTTER_CENTER_X, -0.1, -laneLen / 2 + 0.8)
        scene.add(gm)
      }
      disposables.push(gutterGeo, gutterMat)

      // 两侧霓虹能量护栏（1 档开启）
      const railGeo = new T.CylinderGeometry(0.045, 0.045, laneLen - 0.8, 12)
      railGeo.rotateX(Math.PI / 2)
      const railMatL = new T.MeshStandardMaterial({
        color: 0x38f5ff,
        emissive: 0x18dfff,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      })
      const railMatR = new T.MeshStandardMaterial({
        color: 0x38f5ff,
        emissive: 0x18dfff,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      })
      bumperLeft = new T.Mesh(railGeo, railMatL)
      bumperLeft.position.set(-LANE_HALF_W - 0.03, 0.09, -laneLen / 2 + 0.8)
      bumperRight = new T.Mesh(railGeo, railMatR)
      bumperRight.position.set(LANE_HALF_W + 0.03, 0.09, -laneLen / 2 + 0.8)
      scene.add(bumperLeft, bumperRight)
      disposables.push(railGeo, railMatL, railMatR)

      // 霓虹太空拱门（纵深速度感）
      const archGeo = new T.TorusGeometry(1.18, 0.032, 10, 44, Math.PI)
      const archCyan = new T.MeshBasicMaterial({ color: 0x22f2ff })
      const archPink = new T.MeshBasicMaterial({ color: 0xff46eb })
      ;[2.8, 5.8, 8.8, 12.2].forEach((zPos, i) => {
        const arch = new T.Mesh(archGeo, i % 2 === 0 ? archCyan : archPink)
        arch.position.set(0, 0.02, -zPos)
        scene!.add(arch)
      })
      disposables.push(archGeo, archCyan, archPink)

      // 球道尽头霓虹光门背板
      const backGeo = new T.PlaneGeometry(2.1, 1.35)
      const backMat = new T.MeshBasicMaterial({ color: 0x111842 })
      const backWall = new T.Mesh(backGeo, backMat)
      backWall.position.set(0, 0.62, -PIT_Z - 0.25)
      scene.add(backWall)
      disposables.push(backGeo, backMat)

      // 3D 保龄球
      const ballGeo = new T.SphereGeometry(1, 28, 22)
      const bTex = makeBallTexture(skin)
      ballTextures[skin] = bTex
      const ballMat = new T.MeshStandardMaterial({
        map: bTex,
        roughness: 0.18,
        metalness: 0.25,
        emissive: new T.Color(SKIN_COLORS[skin].glow),
        emissiveIntensity: 0.18,
      })
      ballMesh = new T.Mesh(ballGeo, ballMat)
      scene.add(ballMesh)
      disposables.push(ballGeo, bTex, ballMat)

      // 3D 球瓶公共几何体与材质（LatheGeometry 经典瓶身）
      const pinProfile = [
        new T.Vector2(0.0, 0.0),
        new T.Vector2(0.052, 0.0),
        new T.Vector2(0.078, 0.11),
        new T.Vector2(0.068, 0.22),
        new T.Vector2(0.036, 0.3),
        new T.Vector2(0.044, 0.37),
        new T.Vector2(0.034, 0.43),
        new T.Vector2(0.0, 0.44),
      ]
      const pinGeo = new T.LatheGeometry(pinProfile, 18)
      const pinTex = makePinTexture()
      const pinMat = new T.MeshStandardMaterial({
        map: pinTex,
        roughness: 0.25,
        metalness: 0.1,
        emissive: 0x142252,
        emissiveIntensity: 0.35,
      })
      disposables.push(pinGeo, pinTex, pinMat)

      const markerGeo = new T.RingGeometry(0.105, 0.132, 32)
      markerGeo.rotateX(-Math.PI / 2)
      const markerMat = new T.MeshBasicMaterial({ color: 0xffe85b, side: T.DoubleSide })
      disposables.push(markerGeo, markerMat)
      for (let i = 0; i < 10; i++) {
        const g = new T.Group()
        const m = new T.Mesh(pinGeo, pinMat.clone())
        disposables.push(m.material)
        const marker = new T.Mesh(markerGeo, markerMat)
        marker.position.y = 0.025
        g.add(marker)
        markers.set(i, marker)
        m.rotation.y = Math.PI
        g.add(m)
        g.visible = false
        scene.add(g)
        pinGroups.set(i, g)
        pinMeshes.set(i, m)
      }

      // 发光瞄准线 + 瞄准光点
      const lineBuffer = () => {
        const g = new T.BufferGeometry()
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(300 * 3), 3))
        g.setAttribute('lineDistance', new T.BufferAttribute(new Float32Array(300), 1))
        return g
      }
      const aimGeo = lineBuffer()
      pastLine = new T.Line(
        lineBuffer(),
        new T.LineBasicMaterial({ color: 0xf7d9ff, transparent: true, opacity: 0.42 }),
      )
      pastLine.frustumCulled = false
      scene.add(pastLine)
      disposables.push(pastLine.geometry, pastLine.material as T.Material)
      const aimMat = new T.LineDashedMaterial({
        color: 0x38f5ff,
        dashSize: 0.35,
        gapSize: 0.2,
        transparent: true,
        opacity: 0.9,
      })
      aimLine = new T.Line(aimGeo, aimMat)
      aimLine.frustumCulled = false
      scene.add(aimLine)

      const dotGeo = new T.RingGeometry(0.05, 0.11, 24)
      dotGeo.rotateX(-Math.PI / 2)
      const dotMat = new T.MeshBasicMaterial({ color: 0xff52e5, side: T.DoubleSide })
      aimDot = new T.Mesh(dotGeo, dotMat)
      aimDot.position.y = 0.035
      scene.add(aimDot)
      disposables.push(aimGeo, aimMat, dotGeo, dotMat)

      // 撞击星光粒子池
      sparkPositions = new Float32Array(MAX_SPARKS * 3)
      sparkColors = new Float32Array(MAX_SPARKS * 3)
      const sparkGeo = new T.BufferGeometry()
      sparkGeo.setAttribute('position', new T.BufferAttribute(sparkPositions, 3))
      sparkGeo.setAttribute('color', new T.BufferAttribute(sparkColors, 3))
      const sparkMat = new T.PointsMaterial({
        size: 0.16,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
      sparkPoints = new T.Points(sparkGeo, sparkMat)
      sparkPoints.frustumCulled = false
      scene.add(sparkPoints)
      disposables.push(sparkGeo, sparkMat)

      canvas.addEventListener(
        'webglcontextlost',
        (ev) => {
          ev.preventDefault()
          ensure2dFallback()
        },
        false,
      )

      webgl = true
    } catch {
      ensure2dFallback()
    }
  }

  initThree()

  const sideDock = () => height < 480 && width >= 560

  function updateCameraProjection() {
    if (!camera) return
    const aspect = width / Math.max(1, height)
    camera.aspect = aspect
    // 给投球按钮和蓄力条留出空间，矮屏同步扩大视野。
    camera.fov = aspect < 0.85 ? 58 : height < 480 ? 68 : 55
    const shift = sideDock() ? 0 : Math.max(0, 124 - height * 0.17)
    camera.setViewOffset(width, height, 0, shift, width, height)
  }

  function resize(w: number, h: number, nextDpr = Math.min(window.devicePixelRatio || 1, 2)) {
    width = Math.max(1, Math.round(w))
    height = Math.max(1, Math.round(h))
    dpr = nextDpr
    if (webgl && renderer) {
      renderer.setPixelRatio(dpr)
      renderer.setSize(width, height, false)
      updateCameraProjection()
    } else if (ctx2d) {
      const target = fallbackCanvas || canvas
      target.width = Math.max(1, Math.round(width * dpr))
      target.height = Math.max(1, Math.round(height * dpr))
    }
  }

  function setSkin(next: BallSkin) {
    skin = next
    if (!ballMesh) return
    const mat = ballMesh.material as T.MeshStandardMaterial
    if (!ballTextures[skin]) {
      const tex = makeBallTexture(skin)
      ballTextures[skin] = tex
      disposables.push(tex)
    }
    mat.map = ballTextures[skin]!
    mat.emissive.setHex(SKIN_COLORS[skin].glow)
    mat.needsUpdate = true
    if (ballLight) ballLight.color.setHex(SKIN_COLORS[skin].glow)
  }

  function setBumpers(enabled: boolean) {
    bumpersOn = enabled
    if (bumperLeft) bumperLeft.visible = enabled
    if (bumperRight) bumperRight.visible = enabled
  }

  function flashBumper(side: -1 | 1) {
    if (side < 0) bumperFlashL = 1
    else bumperFlashR = 1
  }

  function burst(x: number, z: number, color = '#38f5ff', count = 16) {
    count = Math.round(count * density)
    for (let i = 0; i < count; i++) {
      if (sparks.length >= MAX_SPARKS) sparks.shift()
      const a = Math.random() * Math.PI * 2
      const spd = 0.8 + Math.random() * 2.8
      sparks.push({
        x,
        y: 0.25 + Math.random() * 0.25,
        z,
        vx: Math.cos(a) * spd,
        vy: 1.2 + Math.random() * 2.6,
        vz: Math.sin(a) * spd,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
        color,
      })
    }
  }

  function stepSparks(dt: number) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]
      s.life += dt
      if (s.life >= s.maxLife) {
        sparks.splice(i, 1)
        continue
      }
      s.vy -= 5.8 * dt
      s.x += s.vx * dt
      s.y = Math.max(0.03, s.y + s.vy * dt)
      s.z += s.vz * dt
    }
  }

  function render2D(world: PhysicsWorld, aim: AimOverlay) {
    if (!ctx2d) return
    const c = ctx2d
    c.save()
    c.scale(dpr, dpr)

    // 深空背景
    const bg = c.createLinearGradient(0, 0, 0, height)
    bg.addColorStop(0, '#070b22')
    bg.addColorStop(1, '#121944')
    c.fillStyle = bg
    c.fillRect(0, 0, width, height)

    // 简单透视投影：(x, z) -> 屏幕 (sx, sy)
    const project = (wx: number, wz: number) => {
      const t = Math.max(0, Math.min(1.15, wz / PIT_Z))
      const nearY = sideDock() ? height * 0.94 : Math.min(height * 0.85, height - 122)
      const farY = height * (sideDock() ? 0.42 : 0.32)
      const sy = nearY + (farY - nearY) * Math.pow(t, 0.78)
      const nearW = Math.min(width * 0.72, height * 0.6, 460)
      const farW = nearW * 0.36
      const laneW = nearW + (farW - nearW) * Math.pow(t, 0.78)
      const sx = width / 2 + (wx / (LANE_HALF_W * 2)) * laneW
      const scale = laneW / (LANE_HALF_W * 2)
      return { sx, sy, scale }
    }

    // 绘制球道梯形
    const bl = project(-LANE_HALF_W, 0)
    const br = project(LANE_HALF_W, 0)
    const fl = project(-LANE_HALF_W, PIT_Z)
    const fr = project(LANE_HALF_W, PIT_Z)

    c.fillStyle = aim.mint ? '#064351' : '#141e52'
    c.beginPath()
    c.moveTo(bl.sx, bl.sy)
    c.lineTo(br.sx, br.sy)
    c.lineTo(fr.sx, fr.sy)
    c.lineTo(fl.sx, fl.sy)
    c.closePath()
    c.fill()

    c.strokeStyle = world.bumpers ? '#38f5ff' : '#6947c7'
    c.lineWidth = world.bumpers ? 4 : 2
    c.stroke()

    // 瞄准线
    if (aim.visible) {
      for (const list of [aim.trace, aim.path]) {
        c.strokeStyle = list === aim.path ? '#38f5ff' : '#fbe2ff77'
        c.lineWidth = 3
        c.setLineDash([8, 6])
        c.beginPath()
        for (const p of list) {
          const pt = project(p.x, p.z)
          c.lineTo(pt.sx, pt.sy)
        }
        c.stroke()
        c.setLineDash([])
      }
      const end = aim.path.at(-1)
      if (end) {
        const p = project(end.x, end.z)
        c.fillStyle = '#ff52e5'
        c.beginPath()
        c.arc(p.sx, p.sy, 6, 0, Math.PI * 2)
        c.fill()
      }
    }

    // 球瓶（按远到近排序）
    const sortedPins = [...world.pins].sort((a, b) => b.z - a.z)
    for (const pin of sortedPins) {
      const p = project(pin.x, pin.z)
      const r = Math.max(4, pin.radius * p.scale)
      c.save()
      c.translate(p.sx, p.sy)
      if (pin.tilt > 0.05) c.rotate(pin.tilt * (pin.tiltDirX >= 0 ? 1 : -1))
      if (aim.targets.includes(pin.id)) {
        c.strokeStyle = '#ffe156'
        c.lineWidth = 3
        c.beginPath()
        c.ellipse(0, 0, r * 1.6, r * 0.55, 0, 0, Math.PI * 2)
        c.stroke()
      }
      c.fillStyle = pin.fallen || (aim.star && aim.targets.includes(pin.id)) ? '#ffe066' : '#eef5ff'
      c.beginPath()
      c.ellipse(0, -r * 1.4, r * 0.72, r * 1.6, 0, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = '#ff46eb'
      c.fillRect(-r * 0.55, -r * 2.0, r * 1.1, Math.max(2, r * 0.3))
      c.restore()
    }

    // 保龄球
    const bp = project(world.ball.x, world.ball.z)
    const brPx = Math.max(8, world.ball.radius * bp.scale)
    c.fillStyle = SKIN_COLORS[skin].base
    c.beginPath()
    c.arc(bp.sx, bp.sy - brPx, brPx, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#ffffff'
    c.lineWidth = 2
    c.stroke()

    c.restore()
  }

  function paintLine(line: T.Line, path: Point[]) {
    line.visible = path.length > 1
    if (!line.visible) return
    const pos = line.geometry.getAttribute('position') as T.BufferAttribute
    const distance = line.geometry.getAttribute('lineDistance') as T.BufferAttribute
    let len = 0
    for (let i = 0; i < path.length; i++) {
      const p = path[i]
      if (i) len += Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z)
      pos.setXYZ(i, p.x, 0.035, -p.z)
      distance.setX(i, len)
    }
    pos.needsUpdate = distance.needsUpdate = true
    line.geometry.setDrawRange(0, path.length)
  }
  function render(world: PhysicsWorld, aim: AimOverlay, dt: number) {
    if (destroyed) return
    density = aim.calm ? 0 : aim.particles
    if (!aim.calm) animTime += dt
    if (floor) floor.color.setHex(aim.mint ? 0x5fffe2 : 0xffffff)
    stepSparks(dt)

    if (!webgl || !renderer || !scene || !camera || !ballMesh) {
      render2D(world, aim)
      return
    }

    // 动态跟随镜头
    const followZ =
      aim.follow && world.ball.launched
        ? Math.min(aim.focus ? 10 : 6.4, Math.max(0, world.ball.z - 1.2))
        : 0
    const targetCamZ = 3.55 - followZ * 0.78
    const targetCamY = 2.05 - followZ * 0.07
    const targetCamX = !aim.follow ? 0 : world.ball.launched ? world.ball.x * 0.35 : aim.x * 0.35
    const lerp = Math.min(1, dt * 7)
    camera.position.x += (targetCamX - camera.position.x) * lerp
    camera.position.y += (targetCamY - camera.position.y) * lerp
    camera.position.z += (targetCamZ - camera.position.z) * lerp
    camera.lookAt(
      aim.follow ? world.ball.x * 0.25 : 0,
      0.22,
      -Math.min(HEAD_PIN_Z + 0.6, 7.2 + followZ * 0.6),
    )

    // 远景行星与星空缓动
    if (planetGroup) planetGroup.rotation.y = animTime * 0.14
    if (starField) starField.rotation.z = Math.sin(animTime * 0.08) * 0.04

    // 护栏状态与碰撞闪光
    setBumpers(world.bumpers)
    bumperFlashL = Math.max(0, bumperFlashL - dt * 3.8)
    bumperFlashR = Math.max(0, bumperFlashR - dt * 3.8)
    if (bumperLeft) {
      const m = bumperLeft.material as T.MeshStandardMaterial
      m.emissive.setHex(bumperFlashL > 0.05 ? 0xff46eb : 0x18dfff)
      m.emissiveIntensity = 1.2 + bumperFlashL * 2.5 + Math.sin(animTime * 3) * 0.2
    }
    if (bumperRight) {
      const m = bumperRight.material as T.MeshStandardMaterial
      m.emissive.setHex(bumperFlashR > 0.05 ? 0xff46eb : 0x18dfff)
      m.emissiveIntensity = 1.2 + bumperFlashR * 2.5 + Math.sin(animTime * 3) * 0.2
    }

    // 同步保龄球位置与滚动
    const b = world.ball
    ballMesh.scale.setScalar(b.radius)
    ballMesh.position.set(b.x, b.inGutter !== 0 ? b.radius - 0.06 : b.radius, -b.z)
    ballMesh.rotation.set(-b.rollAngle, 0, -b.sideAngle)
    if (ballLight) {
      ballLight.position.set(b.x, 0.55, -b.z)
    }

    // 投球尾迹粒子
    if (b.launched && b.z < PIT_Z - 0.2 && Math.random() < 0.65) {
      burst(b.x, b.z, SKIN_COLORS[skin].stripe, 1)
    }

    // 同步球瓶
    const visibleIds = new Set<number>()
    const tiltAxis = new T.Vector3()
    for (const pin of world.pins) {
      visibleIds.add(pin.id)
      const g = pinGroups.get(pin.id)
      if (!g) continue
      g.visible = true
      const highlighted = aim.targets.includes(pin.id)
      markers.get(pin.id)!.visible = highlighted && !pin.fallen
      const mat = pinMeshes.get(pin.id)!.material as T.MeshStandardMaterial
      mat.emissive.setHex(aim.star && highlighted ? 0xffb700 : 0x142252)
      mat.emissiveIntensity = aim.star && highlighted ? 0.9 : 0.35
      g.position.set(pin.x, pin.z > PIT_Z ? -0.15 : 0, -pin.z)
      const scale = pin.radius / 0.064
      g.scale.setScalar(scale)
      if (pin.tilt > 0.001) {
        // 倾倒方向 (tiltDirX, 0, -tiltDirZ)，旋转轴为 Y × dir = (-tiltDirZ, 0, -tiltDirX)
        tiltAxis.set(-pin.tiltDirZ, 0, -pin.tiltDirX).normalize()
        g.quaternion.setFromAxisAngle(tiltAxis, pin.tilt)
      } else {
        g.quaternion.identity()
      }
    }
    for (const [id, g] of pinGroups.entries()) {
      if (!visibleIds.has(id)) g.visible = false
    }

    // 同步瞄准线
    if (aimLine && aimDot && pastLine) {
      paintLine(aimLine, aim.path)
      paintLine(pastLine, aim.trace)
      const end = aim.path.at(-1)
      aimDot.visible = aim.visible && !!end
      if (end) aimDot.position.set(end.x, 0.04, -end.z)
      aimDot.scale.setScalar(1.1 + Math.sin(animTime * 8) * 0.16)
    }

    // 同步星光粒子
    if (sparkPoints && sparkPositions && sparkColors) {
      const tmp = new T.Color()
      for (let i = 0; i < MAX_SPARKS; i++) {
        if (i < sparks.length) {
          const s = sparks[i]
          sparkPositions[i * 3] = s.x
          sparkPositions[i * 3 + 1] = s.y
          sparkPositions[i * 3 + 2] = -s.z
          tmp.set(s.color)
          const fade = 1 - s.life / s.maxLife
          sparkColors[i * 3] = tmp.r * fade
          sparkColors[i * 3 + 1] = tmp.g * fade
          sparkColors[i * 3 + 2] = tmp.b * fade
        } else {
          sparkPositions[i * 3] = 0
          sparkPositions[i * 3 + 1] = -99
          sparkPositions[i * 3 + 2] = 0
        }
      }
      ;(sparkPoints.geometry.getAttribute('position') as T.BufferAttribute).needsUpdate = true
      ;(sparkPoints.geometry.getAttribute('color') as T.BufferAttribute).needsUpdate = true
    }

    renderer.render(scene, camera)
  }

  function destroy() {
    destroyed = true
    for (const d of disposables) d.dispose()
    disposables.length = 0
    if (renderer) {
      renderer.dispose()
      renderer = null
    }
    if (fallbackCanvas && fallbackCanvas.parentElement) {
      fallbackCanvas.parentElement.removeChild(fallbackCanvas)
      fallbackCanvas = null
    }
  }

  return {
    resize,
    laneWidth() {
      if (!webgl || !camera) return Math.min(width * 0.72, height * 0.6, 460) * 0.96
      const left = new T.Vector3(-LANE_HALF_W, 0, -0.4).project(camera)
      const right = new T.Vector3(LANE_HALF_W, 0, -0.4).project(camera)
      return Math.max(40, ((right.x - left.x) * width) / 2)
    },
    setSkin,
    setBumpers,
    flashBumper,
    burst,
    render,
    isWebGL: () => webgl,
    destroy,
  }
}
