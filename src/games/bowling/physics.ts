// 轻量 2.5D 保龄球物理引擎：球-瓶、瓶-瓶弹性碰撞、多米诺倾倒连锁、护栏反弹与沟槽滑落

export const LANE_HALF_W = 0.56
export const GUTTER_CENTER_X = 0.70
export const HEAD_PIN_Z = 10.8
export const PIT_Z = 13.4

export interface PinBody {
  id: number
  x: number
  z: number
  vx: number
  vz: number
  tilt: number
  tiltVel: number
  tiltDirX: number
  tiltDirZ: number
  fallen: boolean
  radius: number
}

export interface BallBody {
  x: number
  z: number
  vx: number
  vz: number
  spin: number
  radius: number
  rollAngle: number
  sideAngle: number
  inGutter: -1 | 0 | 1
  launched: boolean
}

export interface PhysicsWorld {
  level: number
  bumpers: boolean
  ball: BallBody
  pins: PinBody[]
  elapsed: number
  settled: boolean
  hitOnce: boolean
}

export interface StepEvents {
  settled: boolean
  bumperHits: { x: number; z: number; speed: number }[]
  pinHits: { x: number; z: number; intensity: number; pinId: number }[]
  gutterEntered: boolean
  newlyFallen: number[]
}

export function ballRadiusFor(level: number) {
  return level === 1 ? 0.155 : 0.135
}

export function pinRadiusFor(level: number) {
  return level === 1 ? 0.072 : 0.064
}

export function pinLayout(level: number): { id: number; x: number; z: number }[] {
  const rows = level === 1 ? 3 : 4
  const dx = level === 1 ? 0.34 : 0.295
  const dz = level === 1 ? 0.33 : 0.285
  const out: { id: number; x: number; z: number }[] = []
  let id = 0
  for (let row = 0; row < rows; row++) {
    const count = row + 1
    const z = HEAD_PIN_Z + row * dz
    for (let col = 0; col < count; col++) {
      const x = (col - (count - 1) / 2) * dx
      out.push({ id: id++, x, z })
    }
  }
  return out
}

export function createWorld(level: number, standingIds: number[], startX = 0): PhysicsWorld {
  const bumpers = level === 1
  const bRad = ballRadiusFor(level)
  const pRad = pinRadiusFor(level)
  const standingSet = new Set(standingIds)
  const pins: PinBody[] = pinLayout(level)
    .filter((p) => standingSet.has(p.id))
    .map((p) => ({
      id: p.id,
      x: p.x,
      z: p.z,
      vx: 0,
      vz: 0,
      tilt: 0,
      tiltVel: 0,
      tiltDirX: 0,
      tiltDirZ: 1,
      fallen: false,
      radius: pRad,
    }))

  const clampedX = Math.max(-LANE_HALF_W + bRad + 0.03, Math.min(LANE_HALF_W - bRad - 0.03, startX))

  return {
    level,
    bumpers,
    ball: {
      x: clampedX,
      z: 0.4,
      vx: 0,
      vz: 0,
      spin: 0,
      radius: bRad,
      rollAngle: 0,
      sideAngle: 0,
      inGutter: 0,
      launched: false,
    },
    pins,
    elapsed: 0,
    settled: false,
    hitOnce: false,
  }
}

export function launchBall(
  world: PhysicsWorld,
  opts: { angle: number; speed: number; spin?: number },
) {
  const speed = Math.max(5.5, Math.min(13.5, opts.speed))
  // 1 档萌芽球道对过大角度做轻度纠偏，让小朋友更容易打中球瓶
  const maxAngle = world.level === 1 ? 0.34 : 0.44
  let angle = Math.max(-maxAngle, Math.min(maxAngle, opts.angle))
  if (world.level === 1) {
    angle *= 0.85
  }
  const spin = world.level === 1 ? 0 : Math.max(-1.8, Math.min(1.8, opts.spin || 0))
  world.ball.vx = Math.sin(angle) * speed
  world.ball.vz = Math.cos(angle) * speed
  world.ball.spin = spin
  world.ball.launched = true
  world.elapsed = 0
  world.settled = false
}

export function stepPhysics(world: PhysicsWorld, dt: number): StepEvents {
  const events: StepEvents = {
    settled: world.settled,
    bumperHits: [],
    pinHits: [],
    gutterEntered: false,
    newlyFallen: [],
  }
  if (!world.ball.launched || world.settled) return events

  const safeDt = Math.min(0.05, Math.max(0.001, dt))
  const subSteps = 4
  const h = safeDt / subSteps
  const ballMass = world.level === 1 ? 7.5 : 6.2
  const pinMass = 1.0
  const ball = world.ball

  for (let s = 0; s < subSteps; s++) {
    // 1. 推进保龄球
    if (ball.z < PIT_Z) {
      if (ball.inGutter === 0) {
        // 轻微侧旋（弧线球）
        if (ball.spin !== 0 && ball.z > 2.2) {
          ball.vx += ball.spin * (ball.vz / 9.5) * h
        }
        // 球道微弱摩擦
        const drag = Math.pow(0.985, h * 60)
        ball.vx *= drag
        ball.vz *= drag
        if (ball.vz < 3.6) ball.vz = 3.6

        ball.x += ball.vx * h
        ball.z += ball.vz * h

        // 左右边界：护栏反弹 or 落入星际沟槽
        const limit = LANE_HALF_W - ball.radius
        if (world.bumpers) {
          if (ball.x < -limit) {
            ball.x = -limit
            ball.vx = Math.abs(ball.vx) * 0.84
            events.bumperHits.push({ x: -LANE_HALF_W, z: ball.z, speed: Math.abs(ball.vx) })
          } else if (ball.x > limit) {
            ball.x = limit
            ball.vx = -Math.abs(ball.vx) * 0.84
            events.bumperHits.push({ x: LANE_HALF_W, z: ball.z, speed: Math.abs(ball.vx) })
          }
        } else if (Math.abs(ball.x) > LANE_HALF_W + 0.01) {
          ball.inGutter = ball.x > 0 ? 1 : -1
          ball.vx = 0
          ball.spin = 0
          events.gutterEntered = true
        }
      } else {
        // 沟槽内滑向终点
        const targetX = ball.inGutter * GUTTER_CENTER_X
        ball.x += (targetX - ball.x) * Math.min(1, h * 14)
        ball.vz = Math.max(4.2, ball.vz * Math.pow(0.98, h * 60))
        ball.z += ball.vz * h
      }

      ball.rollAngle += (ball.vz * h) / ball.radius
      ball.sideAngle += (ball.vx * h) / ball.radius
    } else {
      ball.z = PIT_Z
      ball.vx *= 0.8
      ball.vz = 0
    }

    // 2. 球与球瓶碰撞（仅球在球道内时）
    if (ball.inGutter === 0 && ball.z < PIT_Z) {
      for (const pin of world.pins) {
        if (pin.z > PIT_Z + 0.4) continue
        const dx = pin.x - ball.x
        const dz = pin.z - ball.z
        const minDist = ball.radius + pin.radius * (world.level === 1 ? 1.12 : 1.04)
        const distSq = dx * dx + dz * dz
        if (distSq < minDist * minDist && distSq > 1e-8) {
          const dist = Math.sqrt(distSq)
          const nx = dx / dist
          const nz = dz / dist
          const overlap = minDist - dist
          pin.x += nx * overlap * 0.88
          pin.z += nz * overlap * 0.88
          ball.x -= nx * overlap * 0.12
          ball.z -= nz * overlap * 0.12

          const rvx = pin.vx - ball.vx
          const rvz = pin.vz - ball.vz
          const vn = rvx * nx + rvz * nz
          if (vn < 0) {
            const e = 0.62
            const j = (-(1 + e) * vn) / (1 / ballMass + 1 / pinMass)
            const jx = j * nx
            const jz = j * nz
            ball.vx -= jx / ballMass
            ball.vz -= jz / ballMass
            pin.vx += jx / pinMass
            pin.vz += jz / pinMass

            // 赋予倾倒方向与角速度
            const speed = Math.hypot(pin.vx, pin.vz)
            if (speed > 0.2) {
              pin.tiltDirX = pin.vx / speed
              pin.tiltDirZ = pin.vz / speed
              pin.tiltVel = Math.max(pin.tiltVel, Math.min(18, speed * 2.1 + 3.2))
            }
            world.hitOnce = true
            events.pinHits.push({
              x: pin.x,
              z: pin.z,
              intensity: Math.min(1, -vn / 9),
              pinId: pin.id,
            })
          }
        }
      }
    }

    // 3. 球瓶之间碰撞（连锁反应）
    for (let i = 0; i < world.pins.length; i++) {
      const a = world.pins[i]
      if (a.z > PIT_Z + 0.5) continue
      for (let j = i + 1; j < world.pins.length; j++) {
        const b = world.pins[j]
        if (b.z > PIT_Z + 0.5) continue
        // 倾倒中的球瓶在倒下方向具有更长的碰撞扫掠范围（模拟多米诺砸倒）
        const aSweep = a.tilt > 0.25 ? 0.085 * Math.sin(a.tilt) : 0
        const bSweep = b.tilt > 0.25 ? 0.085 * Math.sin(b.tilt) : 0
        const ax = a.x + a.tiltDirX * aSweep
        const az = a.z + a.tiltDirZ * aSweep
        const bx = b.x + b.tiltDirX * bSweep
        const bz = b.z + b.tiltDirZ * bSweep
        const dx = bx - ax
        const dz = bz - az
        const minDist = a.radius + b.radius + (aSweep + bSweep) * 0.45
        const distSq = dx * dx + dz * dz
        if (distSq < minDist * minDist && distSq > 1e-8) {
          const dist = Math.sqrt(distSq)
          const nx = dx / dist
          const nz = dz / dist
          const overlap = (minDist - dist) * 0.5
          a.x -= nx * overlap
          a.z -= nz * overlap
          b.x += nx * overlap
          b.z += nz * overlap

          const rvx = b.vx - a.vx
          const rvz = b.vz - a.vz
          const vn = rvx * nx + rvz * nz
          if (vn < 0) {
            const e = 0.72
            const imp = (-(1 + e) * vn) / 2
            a.vx -= imp * nx
            a.vz -= imp * nz
            b.vx += imp * nx
            b.vz += imp * nz

            for (const p of [a, b]) {
              const spd = Math.hypot(p.vx, p.vz)
              if (spd > 0.35) {
                p.tiltDirX = p.vx / spd
                p.tiltDirZ = p.vz / spd
                p.tiltVel = Math.max(p.tiltVel, Math.min(16, spd * 2.2 + 2.4))
              }
            }
            if (-vn > 0.6) {
              events.pinHits.push({
                x: (a.x + b.x) / 2,
                z: (a.z + b.z) / 2,
                intensity: Math.min(0.85, -vn / 8),
                pinId: b.id,
              })
            }
          }
        }
      }
    }

    // 4. 更新球瓶位移、摩擦与倾倒
    for (const pin of world.pins) {
      const wasFallen = pin.fallen
      pin.x += pin.vx * h
      pin.z += pin.vz * h
      const pDrag = Math.pow(0.935, h * 60)
      pin.vx *= pDrag
      pin.vz *= pDrag

      if (world.bumpers) {
        const pLimit = LANE_HALF_W - pin.radius
        if (pin.x < -pLimit) {
          pin.x = -pLimit
          pin.vx = Math.abs(pin.vx) * 0.55
        } else if (pin.x > pLimit) {
          pin.x = pLimit
          pin.vx = -Math.abs(pin.vx) * 0.55
        }
      }

      // 倾倒重力扭矩
      if (pin.tilt > 0.16 || pin.tiltVel > 0) {
        if (pin.tilt > 0.24) {
          pin.tiltVel += 11.5 * Math.sin(Math.min(Math.PI / 2, pin.tilt)) * h
        } else if (pin.tiltVel < 1.2) {
          // 轻微晃动后回正
          pin.tiltVel -= 8.0 * pin.tilt * h
          pin.tiltVel *= Math.pow(0.88, h * 60)
        }
        pin.tilt += pin.tiltVel * h
        if (pin.tilt < 0) {
          pin.tilt = 0
          pin.tiltVel = 0
        }
        if (pin.tilt >= Math.PI / 2) {
          pin.tilt = Math.PI / 2
          pin.tiltVel = 0
        }
      }

      if (
        !pin.fallen &&
        (pin.tilt >= 0.68 || Math.abs(pin.x) > LANE_HALF_W + 0.08 || pin.z > PIT_Z - 0.15)
      ) {
        pin.fallen = true
      }
      if (!wasFallen && pin.fallen) {
        events.newlyFallen.push(pin.id)
      }
    }
  }

  world.elapsed += safeDt

  // 判断本投是否稳定结束
  const ballDone = ball.z >= PIT_Z - 0.02
  const pinsQuiet = world.pins.every((p) => {
    const spd = Math.hypot(p.vx, p.vz)
    const tiltDone = p.tilt === 0 || p.tilt >= Math.PI / 2 - 0.05
    return spd < 0.12 && tiltDone
  })

  if ((ballDone && pinsQuiet && world.elapsed > 0.6) || (ballDone && world.elapsed > 3.2) || world.elapsed > 4.6) {
    world.settled = true
    events.settled = true
  }

  return events
}

export function fallenPinIds(world: PhysicsWorld): number[] {
  return world.pins.filter((p) => p.fallen).map((p) => p.id)
}
