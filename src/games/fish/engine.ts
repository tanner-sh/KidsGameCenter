import {
  SPECIES,
  SPECIES_BY_ID,
  createMission,
  createSwimPath,
  evalBezier,
  evalBezierTangent,
  pickSpecies,
  type BezierPath,
  type FishSpecies,
  type OceanMission,
} from './species.ts'

export type FishMode = 'free' | 'mission' | 'timed'

export interface CannonTier {
  level: 1 | 2 | 3
  name: string
  power: number
  netRadius: number
  bulletSpeed: number
  cooldown: number
  color: string
}

export const CANNON_TIERS: readonly CannonTier[] = [
  {
    level: 1,
    name: '小泡泡',
    power: 1.0,
    netRadius: 54,
    bulletSpeed: 760,
    cooldown: 0.19,
    color: '#38bdf8',
  },
  {
    level: 2,
    name: '彩虹网',
    power: 1.8,
    netRadius: 74,
    bulletSpeed: 700,
    cooldown: 0.25,
    color: '#c084fc',
  },
  {
    level: 3,
    name: '超级网',
    power: 3.0,
    netRadius: 96,
    bulletSpeed: 640,
    cooldown: 0.34,
    color: '#fbbf24',
  },
]

export interface FishEntity {
  id: number
  speciesId: string
  path: BezierPath
  t: number
  duration: number
  x: number
  y: number
  angle: number
  hp: number
  maxHp: number
  radius: number
  phase: number
  hitFlash: number
  caught: boolean
}

export interface BulletEntity {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  tier: 1 | 2 | 3
  power: number
  netRadius: number
  color: string
  targetX?: number
  targetY?: number
}

export interface NetEntity {
  id: number
  x: number
  y: number
  radius: number
  color: string
  age: number
  duration: number
  rainbow?: boolean
}

export interface FloatingPopup {
  id: number
  x: number
  y: number
  text: string
  color: string
  age: number
  duration: number
  big?: boolean
}

export interface StarOrb {
  id: number
  x: number
  y: number
  startX: number
  startY: number
  age: number
  duration: number
  color: string
}

export interface AmbientBubble {
  x: number
  y: number
  r: number
  speed: number
  wobble: number
  phase: number
}

export interface FishEvents {
  onFire?: (tier: 1 | 2 | 3) => void
  onNet?: (rainbow: boolean) => void
  onCatch?: (species: FishSpecies, points: number, combo: number) => void
  onHit?: (species: FishSpecies) => void
  onMissionComplete?: (mission: OceanMission) => void
  onSchoolIncoming?: () => void
  onRainbowReady?: () => void
  onRainbowBurst?: (caughtCount: number) => void
  onRoundEnd?: () => void
}

export interface FishEngineState {
  width: number
  height: number
  mode: FishMode
  difficulty: number
  calm: boolean
  score: number
  caught: number
  combo: number
  maxCombo: number
  comboTimer: number
  cannonTier: 1 | 2 | 3
  cannonAngle: number
  cannonRecoil: number
  fireCooldown: number
  rainbowCharge: number
  timeLeft: number
  duration: number
  finished: boolean
  missionsDone: number
  mission: OceanMission | null
  dex: Record<string, number>
  fishes: FishEntity[]
  bullets: BulletEntity[]
  nets: NetEntity[]
  popups: FloatingPopup[]
  orbs: StarOrb[]
  bubbles: AmbientBubble[]
  bannerText: string
  bannerTimer: number
  elapsed: number
}

export class FishEngine {
  state: FishEngineState
  private nextId = 1
  private spawnTimer = 0
  private schoolTimer = 14
  private rng: () => number
  private events: FishEvents

  constructor(
    width: number,
    height: number,
    options: {
      mode?: FishMode
      difficulty?: number
      calm?: boolean
      dex?: Record<string, number>
      rng?: () => number
      events?: FishEvents
    } = {},
  ) {
    this.rng = options.rng ?? Math.random
    this.events = options.events ?? {}
    const mode = options.mode ?? 'free'
    const duration = mode === 'timed' ? 60 : mode === 'mission' ? 90 : 0

    this.state = {
      width: Math.max(320, width),
      height: Math.max(320, height),
      mode,
      difficulty: options.difficulty ?? 1,
      calm: !!options.calm,
      score: 0,
      caught: 0,
      combo: 0,
      maxCombo: 0,
      comboTimer: 0,
      cannonTier: 1,
      cannonAngle: -Math.PI / 2,
      cannonRecoil: 0,
      fireCooldown: 0,
      rainbowCharge: 0,
      timeLeft: duration,
      duration,
      finished: false,
      missionsDone: 0,
      mission: mode === 'timed' ? null : createMission(0, this.rng),
      dex: { ...(options.dex ?? {}) },
      fishes: [],
      bullets: [],
      nets: [],
      popups: [],
      orbs: [],
      bubbles: [],
      bannerText: '',
      bannerTimer: 0,
      elapsed: 0,
    }

    this.initAmbientBubbles()
    this.seedInitialFishes()
  }

  get cannonX() {
    return this.state.width * 0.5
  }

  get cannonY() {
    return this.state.height - 34
  }

  private initAmbientBubbles() {
    const count = this.state.calm ? 12 : 24
    this.state.bubbles = Array.from({ length: count }, () => ({
      x: this.rng() * this.state.width,
      y: this.rng() * this.state.height,
      r: 3 + this.rng() * 7,
      speed: 18 + this.rng() * 34,
      wobble: 10 + this.rng() * 18,
      phase: this.rng() * Math.PI * 2,
    }))
  }

  private seedInitialFishes() {
    const initial = this.state.calm ? 8 : 12
    for (let i = 0; i < initial; i++) {
      const sp = pickSpecies(this.rng, i > 4)
      const fish = this.createFishEntity(sp)
      fish.t = 0.08 + this.rng() * 0.65
      this.positionFish(fish)
      this.state.fishes.push(fish)
    }
  }

  resize(width: number, height: number) {
    this.state.width = Math.max(320, width)
    this.state.height = Math.max(320, height)
  }

  setCannonTier(tier: 1 | 2 | 3) {
    this.state.cannonTier = tier
  }

  stepCannonTier(delta: 1 | -1) {
    const next = Math.max(1, Math.min(3, this.state.cannonTier + delta)) as 1 | 2 | 3
    this.state.cannonTier = next
    return next
  }

  aimAt(x: number, y: number) {
    const dx = x - this.cannonX
    const dy = y - this.cannonY
    const raw = Math.atan2(dy, dx)
    // Clamp upward cone so cannon always shoots into the ocean (-168 deg to -12 deg)
    const minA = -Math.PI + 0.2
    const maxA = -0.2
    if (dy > 12) {
      this.state.cannonAngle = dx < 0 ? minA : maxA
    } else {
      this.state.cannonAngle = Math.max(minA, Math.min(maxA, raw))
    }
  }

  rotateCannon(deltaRad: number) {
    const minA = -Math.PI + 0.2
    const maxA = -0.2
    this.state.cannonAngle = Math.max(minA, Math.min(maxA, this.state.cannonAngle + deltaRad))
  }

  fireAt(x?: number, y?: number): boolean {
    if (this.state.finished) return false
    if (x !== undefined && y !== undefined) this.aimAt(x, y)
    if (this.state.fireCooldown > 0) return false

    const tierInfo = CANNON_TIERS[this.state.cannonTier - 1]
    const angle = this.state.cannonAngle
    const muzzleDist = 52
    const bx = this.cannonX + Math.cos(angle) * muzzleDist
    const by = this.cannonY + Math.sin(angle) * muzzleDist

    this.state.bullets.push({
      id: this.nextId++,
      x: bx,
      y: by,
      vx: Math.cos(angle) * tierInfo.bulletSpeed,
      vy: Math.sin(angle) * tierInfo.bulletSpeed,
      angle,
      tier: tierInfo.level,
      power: tierInfo.power * (this.state.difficulty === 1 ? 1.15 : 1),
      netRadius: tierInfo.netRadius,
      color: tierInfo.color,
      targetX: x,
      targetY: y,
    })

    this.state.fireCooldown = tierInfo.cooldown
    this.state.cannonRecoil = 1
    this.events.onFire?.(tierInfo.level)
    return true
  }

  triggerRainbowWave(): number {
    if (this.state.finished || this.state.rainbowCharge < 100) return 0
    this.state.rainbowCharge = 0
    const cx = this.state.width * 0.5
    const cy = this.state.height * 0.45
    const radius = Math.min(this.state.width, this.state.height) * 0.48

    this.state.nets.push({
      id: this.nextId++,
      x: cx,
      y: cy,
      radius,
      color: '#fde047',
      age: 0,
      duration: 0.72,
      rainbow: true,
    })

    let caughtNow = 0
    for (const fish of this.state.fishes) {
      if (fish.caught) continue
      const d = Math.hypot(fish.x - cx, fish.y - cy)
      if (d <= radius + fish.radius) {
        this.captureFish(fish, true)
        caughtNow++
      }
    }

    this.showBanner('🌈 彩虹泡泡大潮！', 2.0)
    this.events.onNet?.(true)
    this.events.onRainbowBurst?.(caughtNow)
    return caughtNow
  }

  private createFishEntity(species: FishSpecies, pathOverride?: BezierPath): FishEntity {
    const path = pathOverride ?? createSwimPath(this.state.width, this.state.height, species.radius, this.rng)
    const speedScale = (this.state.difficulty === 1 ? 0.85 : 1.05) * (this.state.calm ? 0.82 : 1)
    const speed = species.speed * speedScale * (0.9 + this.rng() * 0.22)
    const hpScale = this.state.difficulty === 1 ? 0.85 : 1.05
    const maxHp = Math.max(1, species.hp * hpScale)
    const fish: FishEntity = {
      id: this.nextId++,
      speciesId: species.id,
      path,
      t: 0,
      duration: Math.max(3.5, path.length / speed),
      x: path.p0.x,
      y: path.p0.y,
      angle: 0,
      hp: maxHp,
      maxHp,
      radius: species.radius,
      phase: this.rng() * Math.PI * 2,
      hitFlash: 0,
      caught: false,
    }
    this.positionFish(fish)
    return fish
  }

  private positionFish(fish: FishEntity) {
    const pos = evalBezier(fish.path, fish.t)
    const tan = evalBezierTangent(fish.path, fish.t)
    fish.x = pos.x
    fish.y = pos.y
    fish.angle = Math.atan2(tan.y, tan.x)
  }

  private spawnWave() {
    const maxFishes = this.state.calm ? 12 : 18
    if (this.state.fishes.length >= maxFishes) return

    const sp = pickSpecies(this.rng, this.state.elapsed > 4)
    const count =
      sp.schoolMin === sp.schoolMax
        ? sp.schoolMin
        : sp.schoolMin + Math.floor(this.rng() * (sp.schoolMax - sp.schoolMin + 1))

    const basePath = createSwimPath(this.state.width, this.state.height, sp.radius, this.rng)
    for (let i = 0; i < count && this.state.fishes.length < maxFishes; i++) {
      const offsetY = (i - (count - 1) / 2) * (sp.radius * 1.45)
      const path: BezierPath = {
        p0: { x: basePath.p0.x, y: basePath.p0.y + offsetY },
        p1: { x: basePath.p1.x, y: basePath.p1.y + offsetY },
        p2: { x: basePath.p2.x, y: basePath.p2.y + offsetY },
        p3: { x: basePath.p3.x, y: basePath.p3.y + offsetY },
        length: basePath.length,
      }
      const fish = this.createFishEntity(sp, path)
      fish.t = -i * 0.045
      this.state.fishes.push(fish)
    }
  }

  spawnFishSchool() {
    const sp = SPECIES[Math.floor(this.rng() * 3)]
    const fromLeft = this.rng() < 0.5
    const yMid = this.state.height * (0.3 + this.rng() * 0.25)
    const rows = 2
    const cols = 4
    const margin = sp.radius + 50
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const yOff = (r - 0.5) * 62
        const path: BezierPath = {
          p0: { x: fromLeft ? -margin : this.state.width + margin, y: yMid + yOff },
          p1: { x: this.state.width * 0.33, y: yMid + yOff - 36 },
          p2: { x: this.state.width * 0.66, y: yMid + yOff + 36 },
          p3: { x: fromLeft ? this.state.width + margin : -margin, y: yMid + yOff },
          length: this.state.width + margin * 2,
        }
        const fish = this.createFishEntity(sp, path)
        fish.t = -c * 0.055
        this.state.fishes.push(fish)
      }
    }
    this.showBanner(`✨ ${sp.name}鱼群游来啦！`, 2.2)
    this.events.onSchoolIncoming?.()
  }

  private showBanner(text: string, duration = 2) {
    this.state.bannerText = text
    this.state.bannerTimer = duration
  }

  private detonateBullet(b: BulletEntity) {
    this.state.nets.push({
      id: this.nextId++,
      x: b.x,
      y: b.y,
      radius: b.netRadius,
      color: b.color,
      age: 0,
      duration: 0.42,
    })
    this.events.onNet?.(false)

    for (const fish of this.state.fishes) {
      if (fish.caught || fish.t < 0 || fish.t > 1) continue
      const d = Math.hypot(fish.x - b.x, fish.y - b.y)
      if (d <= b.netRadius + fish.radius * 0.85) {
        fish.hp -= b.power
        fish.hitFlash = 0.22
        if (fish.hp <= 0) {
          this.captureFish(fish, false)
        } else {
          const sp = SPECIES_BY_ID.get(fish.speciesId)
          if (sp) this.events.onHit?.(sp)
        }
      }
    }
  }

  private captureFish(fish: FishEntity, fromRainbow: boolean) {
    if (fish.caught) return
    fish.caught = true
    const sp = SPECIES_BY_ID.get(fish.speciesId)
    if (!sp) return

    this.state.caught++
    this.state.combo = this.state.comboTimer > 0 ? this.state.combo + 1 : 1
    this.state.comboTimer = 2.6
    if (this.state.combo > this.state.maxCombo) this.state.maxCombo = this.state.combo

    const comboBonus = this.state.combo >= 3 ? Math.min(20, (this.state.combo - 2) * 4) : 0
    const pts = sp.points + comboBonus
    this.state.score += pts
    this.state.dex[sp.id] = (this.state.dex[sp.id] || 0) + 1

    if (!fromRainbow) {
      const prevCharge = this.state.rainbowCharge
      this.state.rainbowCharge = Math.min(100, this.state.rainbowCharge + (sp.rare ? 22 : 9))
      if (prevCharge < 100 && this.state.rainbowCharge >= 100) {
        this.events.onRainbowReady?.()
      }
    }

    this.state.popups.push({
      id: this.nextId++,
      x: fish.x,
      y: fish.y - 10,
      text: `+${pts}${this.state.combo >= 3 ? ` ×${this.state.combo}` : ''}`,
      color: sp.rare ? '#fde047' : '#ffffff',
      age: 0,
      duration: 0.95,
      big: !!sp.rare || this.state.combo >= 4,
    })

    const orbCount = sp.rare ? 4 : sp.points >= 25 ? 2 : 1
    for (let i = 0; i < orbCount; i++) {
      this.state.orbs.push({
        id: this.nextId++,
        x: fish.x,
        y: fish.y,
        startX: fish.x + (this.rng() - 0.5) * 24,
        startY: fish.y + (this.rng() - 0.5) * 24,
        age: -i * 0.06,
        duration: 0.65,
        color: sp.rare ? '#fde047' : '#7dd3fc',
      })
    }

    // Check mission progress
    const m = this.state.mission
    if (m && (m.speciesId === 'any' || m.speciesId === sp.id)) {
      m.progress++
      if (m.progress >= m.target) {
        this.state.score += m.reward
        this.state.missionsDone++
        this.state.popups.push({
          id: this.nextId++,
          x: this.state.width * 0.5,
          y: 112,
          text: `任务完成 +${m.reward}⭐`,
          color: '#fde047',
          age: 0,
          duration: 1.4,
          big: true,
        })
        this.events.onMissionComplete?.(m)
        this.state.mission = createMission(this.state.missionsDone, this.rng)
      }
    }

    this.events.onCatch?.(sp, pts, this.state.combo)
  }

  update(dt: number) {
    if (this.state.finished) return
    const step = Math.min(0.05, Math.max(0, dt))
    this.state.elapsed += step

    if (this.state.duration > 0) {
      this.state.timeLeft = Math.max(0, this.state.timeLeft - step)
      if (this.state.timeLeft <= 0) {
        this.state.finished = true
        this.events.onRoundEnd?.()
        return
      }
    }

    if (this.state.fireCooldown > 0) this.state.fireCooldown = Math.max(0, this.state.fireCooldown - step)
    if (this.state.cannonRecoil > 0) this.state.cannonRecoil = Math.max(0, this.state.cannonRecoil - step * 6)
    if (this.state.comboTimer > 0) {
      this.state.comboTimer = Math.max(0, this.state.comboTimer - step)
      if (this.state.comboTimer === 0) this.state.combo = 0
    }
    if (this.state.bannerTimer > 0) {
      this.state.bannerTimer = Math.max(0, this.state.bannerTimer - step)
      if (this.state.bannerTimer === 0) this.state.bannerText = ''
    }

    // Spawn logic
    this.spawnTimer -= step
    if (this.spawnTimer <= 0) {
      this.spawnWave()
      this.spawnTimer = this.state.calm ? 1.55 : 1.05
    }
    this.schoolTimer -= step
    if (this.schoolTimer <= 0 && !this.state.calm) {
      this.spawnFishSchool()
      this.schoolTimer = 22 + this.rng() * 10
    }

    // Update fishes
    for (let i = this.state.fishes.length - 1; i >= 0; i--) {
      const f = this.state.fishes[i]
      if (f.caught) {
        this.state.fishes.splice(i, 1)
        continue
      }
      f.t += step / f.duration
      f.phase += step * 7.5
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - step)
      if (f.t > 1.05) {
        this.state.fishes.splice(i, 1)
        continue
      }
      if (f.t >= 0) this.positionFish(f)
    }

    // Update bullets & check collisions
    for (let i = this.state.bullets.length - 1; i >= 0; i--) {
      const b = this.state.bullets[i]
      b.x += b.vx * step
      b.y += b.vy * step

      // Bounce gently off side walls
      if (b.x < 18 && b.vx < 0) {
        b.x = 18
        b.vx = -b.vx
        b.angle = Math.atan2(b.vy, b.vx)
      } else if (b.x > this.state.width - 18 && b.vx > 0) {
        b.x = this.state.width - 18
        b.vx = -b.vx
        b.angle = Math.atan2(b.vy, b.vx)
      }

      // Check direct hit against fishes
      let hit = false
      for (const f of this.state.fishes) {
        if (f.caught || f.t < 0 || f.t > 1) continue
        if (Math.hypot(f.x - b.x, f.y - b.y) <= f.radius + 16) {
          hit = true
          break
        }
      }

      // Or reached top boundary
      if (hit || b.y <= 32 || b.y > this.state.height + 40) {
        if (hit || b.y <= 32) this.detonateBullet(b)
        this.state.bullets.splice(i, 1)
      }
    }

    // Update nets
    for (let i = this.state.nets.length - 1; i >= 0; i--) {
      const n = this.state.nets[i]
      n.age += step
      if (n.age >= n.duration) this.state.nets.splice(i, 1)
    }

    // Update floating score popups
    for (let i = this.state.popups.length - 1; i >= 0; i--) {
      const p = this.state.popups[i]
      p.age += step
      p.y -= 42 * step
      if (p.age >= p.duration) this.state.popups.splice(i, 1)
    }

    // Update star orbs flying to top-left HUD counter
    const hudX = 90
    const hudY = 38
    for (let i = this.state.orbs.length - 1; i >= 0; i--) {
      const o = this.state.orbs[i]
      o.age += step
      if (o.age < 0) continue
      const u = Math.min(1, o.age / o.duration)
      const ease = 1 - Math.pow(1 - u, 3)
      o.x = o.startX + (hudX - o.startX) * ease
      o.y = o.startY + (hudY - o.startY) * ease - Math.sin(u * Math.PI) * 52
      if (u >= 1) this.state.orbs.splice(i, 1)
    }

    // Ambient bubbles
    for (const b of this.state.bubbles) {
      b.y -= b.speed * step
      b.phase += step * 1.8
      if (b.y < -16) {
        b.y = this.state.height + 16
        b.x = this.rng() * this.state.width
      }
    }
  }
}
