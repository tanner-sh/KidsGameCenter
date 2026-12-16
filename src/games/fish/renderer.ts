import { CANNON_TIERS, type FishEngine, type FishEntity } from './engine'
import { SPECIES_BY_ID, type FishSpecies } from './species'

export interface RenderOptions {
  assist: boolean
  calm: boolean
}

export function renderOcean(
  ctx: CanvasRenderingContext2D,
  engine: FishEngine,
  options: RenderOptions,
) {
  const s = engine.state
  const { width: w, height: h, elapsed } = s

  // 1. Ocean gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h)
  if (options.calm) {
    bg.addColorStop(0, '#126491')
    bg.addColorStop(0.55, '#0b4570')
    bg.addColorStop(1, '#062845')
  } else {
    bg.addColorStop(0, '#0ea5e9')
    bg.addColorStop(0.32, '#0369a1')
    bg.addColorStop(0.75, '#074378')
    bg.addColorStop(1, '#05264c')
  }
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // 2. Sunlit underwater caustic shafts
  drawLightShafts(ctx, w, h, elapsed, options.calm)

  // 3. Seabed sand & corals / swaying kelp
  drawSeabed(ctx, w, h, elapsed, options.calm)

  // 4. Ambient rising bubbles
  ctx.save()
  for (const b of s.bubbles) {
    const bx = b.x + Math.sin(b.phase) * b.wobble
    ctx.beginPath()
    ctx.arc(bx, b.y, b.r, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.36)'
    ctx.lineWidth = 1.4
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(bx - b.r * 0.32, b.y - b.r * 0.32, b.r * 0.25, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
    ctx.fill()
  }
  ctx.restore()

  // 5. Optional aiming guide line (assist mode)
  if (options.assist && !s.finished) {
    const cx = engine.cannonX
    const cy = engine.cannonY
    const a = s.cannonAngle
    ctx.save()
    ctx.setLineDash([8, 10])
    ctx.lineDashOffset = -elapsed * 38
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * 56, cy + Math.sin(a) * 56)
    ctx.lineTo(cx + Math.cos(a) * Math.min(w, h) * 0.65, cy + Math.sin(a) * Math.min(w, h) * 0.65)
    ctx.stroke()
    ctx.restore()
  }

  // 6. Fishes
  for (const fish of s.fishes) {
    if (fish.t < 0 || fish.t > 1) continue
    const sp = SPECIES_BY_ID.get(fish.speciesId)
    if (!sp) continue
    drawFish(ctx, fish, sp, elapsed, options.calm)
  }

  // 7. Bubble bullets
  for (const b of s.bullets) {
    ctx.save()
    ctx.translate(b.x, b.y)
    const r = b.tier === 1 ? 11 : b.tier === 2 ? 14 : 17
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(0.55, b.color)
    grad.addColorStop(1, 'rgba(255,255,255,0.25)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()
  }

  // 8. Expanding bubble nets
  for (const net of s.nets) {
    const u = Math.min(1, net.age / net.duration)
    const ease = 1 - Math.pow(1 - u, 3)
    const r = net.radius * (0.35 + 0.65 * ease)
    const alpha = 1 - u

    ctx.save()
    ctx.translate(net.x, net.y)
    ctx.globalAlpha = alpha
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fillStyle = net.rainbow ? 'rgba(253, 224, 71, 0.22)' : 'rgba(186, 230, 253, 0.22)'
    ctx.fill()
    ctx.lineWidth = net.rainbow ? 5 : 3
    ctx.strokeStyle = net.rainbow ? '#fde047' : net.color
    ctx.stroke()

    // Bubble ring droplets around net perimeter
    const dots = net.rainbow ? 16 : 10
    for (let i = 0; i < dots; i++) {
      const ang = (i / dots) * Math.PI * 2 + u * 0.8
      const px = Math.cos(ang) * r
      const py = Math.sin(ang) * r
      ctx.beginPath()
      ctx.arc(px, py, net.rainbow ? 7 : 4.5, 0, Math.PI * 2)
      ctx.fillStyle = net.rainbow
        ? `hsl(${(i * 36 + u * 180) % 360}, 95%, 70%)`
        : 'rgba(255,255,255,0.85)'
      ctx.fill()
    }
    ctx.restore()
  }

  // 9. Star orbs flying to HUD
  for (const o of s.orbs) {
    if (o.age < 0) continue
    drawStar(ctx, o.x, o.y, 11, 5, o.color)
  }

  // 10. Bubble cannon at bottom center
  drawCannon(ctx, engine)

  // 11. Floating score popups
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const p of s.popups) {
    const alpha = Math.max(0, 1 - p.age / p.duration)
    ctx.globalAlpha = alpha
    ctx.font = p.big ? '900 28px system-ui, sans-serif' : '800 21px system-ui, sans-serif'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(5, 38, 76, 0.85)'
    ctx.strokeText(p.text, p.x, p.y)
    ctx.fillStyle = p.color
    ctx.fillText(p.text, p.x, p.y)
  }
  ctx.restore()
}

function drawLightShafts(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  elapsed: number,
  calm: boolean,
) {
  ctx.save()
  const count = calm ? 3 : 5
  for (let i = 0; i < count; i++) {
    const baseX = (w / (count + 1)) * (i + 1)
    const sway = Math.sin(elapsed * 0.45 + i * 1.3) * 34
    const topW = 36 + (i % 2) * 20
    const botW = topW * 2.8
    const grad = ctx.createLinearGradient(baseX, 0, baseX + sway, h * 0.78)
    grad.addColorStop(0, calm ? 'rgba(186, 230, 253, 0.1)' : 'rgba(186, 230, 253, 0.18)')
    grad.addColorStop(1, 'rgba(186, 230, 253, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(baseX - topW * 0.5, 0)
    ctx.lineTo(baseX + topW * 0.5, 0)
    ctx.lineTo(baseX + sway + botW * 0.5, h * 0.78)
    ctx.lineTo(baseX + sway - botW * 0.5, h * 0.78)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

function drawSeabed(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  elapsed: number,
  calm: boolean,
) {
  ctx.save()
  // Soft distant reef hills
  ctx.fillStyle = 'rgba(7, 48, 86, 0.65)'
  ctx.beginPath()
  ctx.moveTo(0, h)
  ctx.quadraticCurveTo(w * 0.25, h - 78, w * 0.5, h - 42)
  ctx.quadraticCurveTo(w * 0.78, h - 84, w, h - 44)
  ctx.lineTo(w, h)
  ctx.closePath()
  ctx.fill()

  // Swaying kelp strands on left & right edges
  const kelps = [0.06, 0.12, 0.18, 0.82, 0.89, 0.94]
  kelps.forEach((ratio, idx) => {
    const x = w * ratio
    const len = 62 + (idx % 3) * 26
    const sway = Math.sin(elapsed * (calm ? 0.9 : 1.7) + idx * 1.4) * 14
    ctx.strokeStyle = idx % 2 === 0 ? 'rgba(16, 185, 129, 0.45)' : 'rgba(52, 211, 153, 0.35)'
    ctx.lineWidth = 7
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, h - 8)
    ctx.quadraticCurveTo(x + sway * 0.5, h - len * 0.55, x + sway, h - len)
    ctx.stroke()
  })

  // Foreground sandy floor
  const sand = ctx.createLinearGradient(0, h - 42, 0, h)
  sand.addColorStop(0, '#0e4d78')
  sand.addColorStop(1, '#083358')
  ctx.fillStyle = sand
  ctx.beginPath()
  ctx.moveTo(0, h - 22)
  ctx.quadraticCurveTo(w * 0.5, h - 46, w, h - 22)
  ctx.lineTo(w, h)
  ctx.lineTo(0, h)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawFish(
  ctx: CanvasRenderingContext2D,
  fish: FishEntity,
  sp: FishSpecies,
  elapsed: number,
  calm: boolean,
) {
  ctx.save()
  ctx.translate(fish.x, fish.y)

  const facingLeft = Math.cos(fish.angle) < 0
  let rot = fish.angle
  if (sp.id === 'jellyfish' || sp.id === 'seahorse') {
    rot = Math.sin(fish.phase * 0.5) * 0.14
    if (facingLeft) ctx.scale(-1, 1)
  } else {
    ctx.rotate(rot)
    if (facingLeft) ctx.scale(1, -1)
  }

  const wag = Math.sin(fish.phase) * (calm ? 0.14 : 0.24)
  const puff = sp.id === 'puffer' && fish.hitFlash > 0 ? 1.18 : 1
  const r = fish.radius * puff

  if (fish.hitFlash > 0) {
    ctx.shadowColor = '#ffffff'
    ctx.shadowBlur = 16
  } else if (sp.rare) {
    ctx.shadowColor = sp.bodyColor
    ctx.shadowBlur = 14
  }

  if (sp.id === 'jellyfish') {
    drawJellyfish(ctx, r, sp, fish.phase)
  } else if (sp.id === 'turtle') {
    drawTurtle(ctx, r, sp, wag)
  } else if (sp.id === 'manta') {
    drawManta(ctx, r, sp, wag)
  } else if (sp.id === 'whale') {
    drawWhale(ctx, r, sp, wag, elapsed)
  } else if (sp.id === 'seahorse') {
    drawSeahorse(ctx, r, sp, wag)
  } else {
    drawStandardFish(ctx, r, sp, wag)
  }

  // Subtle HP dots for multi-hit fish once damaged
  if (fish.hp < fish.maxHp && fish.maxHp > 1) {
    ctx.restore()
    ctx.save()
    ctx.translate(fish.x, fish.y - fish.radius - 10)
    const barW = Math.min(54, fish.radius * 1.4)
    const ratio = Math.max(0, fish.hp / fish.maxHp)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.fillRect(-barW / 2, -3, barW, 6)
    ctx.fillStyle = '#fde047'
    ctx.fillRect(-barW / 2, -3, barW * ratio, 6)
  }

  ctx.restore()
}

function drawStandardFish(
  ctx: CanvasRenderingContext2D,
  r: number,
  sp: FishSpecies,
  wag: number,
) {
  const rx = r * (sp.id === 'puffer' ? 1.0 : 1.25)
  const ry = r * (sp.id === 'puffer' ? 0.95 : 0.78)

  // Tail fin
  ctx.save()
  ctx.translate(-rx * 0.85, 0)
  ctx.rotate(wag)
  ctx.fillStyle = sp.finColor
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.quadraticCurveTo(-r * 0.65, -r * 0.65, -r * 0.85, -r * 0.45)
  ctx.quadraticCurveTo(-r * 0.52, 0, -r * 0.85, r * 0.45)
  ctx.quadraticCurveTo(-r * 0.65, r * 0.65, 0, 0)
  ctx.fill()
  ctx.restore()

  // Dorsal & ventral fins
  ctx.fillStyle = sp.finColor
  ctx.beginPath()
  ctx.ellipse(-rx * 0.1, -ry * 0.85, rx * 0.42, ry * 0.32, -0.25, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(-rx * 0.15, ry * 0.78, rx * 0.3, ry * 0.22, 0.3, 0, Math.PI * 2)
  ctx.fill()

  // Body
  ctx.fillStyle = sp.bodyColor
  ctx.beginPath()
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()

  // Species markings
  if (sp.id === 'clownfish') {
    ctx.fillStyle = sp.accentColor
    ctx.fillRect(-rx * 0.12, -ry * 0.92, rx * 0.24, ry * 1.84)
    ctx.fillRect(rx * 0.34, -ry * 0.76, rx * 0.18, ry * 1.52)
  } else if (sp.id === 'bluetang') {
    ctx.strokeStyle = sp.accentColor
    ctx.lineWidth = r * 0.22
    ctx.beginPath()
    ctx.arc(-rx * 0.1, 0, ry * 0.55, -0.8, 0.8)
    ctx.stroke()
  } else if (sp.id === 'butterfly') {
    ctx.fillStyle = sp.accentColor
    ctx.beginPath()
    ctx.ellipse(-rx * 0.1, 0, rx * 0.45, ry * 0.65, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1e293b'
    ctx.beginPath()
    ctx.arc(-rx * 0.45, -ry * 0.18, r * 0.16, 0, Math.PI * 2)
    ctx.fill()
  } else if (sp.id === 'puffer') {
    ctx.fillStyle = sp.accentColor
    ctx.beginPath()
    ctx.ellipse(0, ry * 0.38, rx * 0.7, ry * 0.45, 0, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = sp.accentColor
    ctx.globalAlpha = 0.55
    ctx.beginPath()
    ctx.ellipse(0, ry * 0.25, rx * 0.65, ry * 0.32, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  // Cartoon eye & smile
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(rx * 0.52, -ry * 0.22, r * 0.22, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(rx * 0.58, -ry * 0.22, r * 0.11, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(rx * 0.62, -ry * 0.27, r * 0.04, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(rx * 0.68, ry * 0.14, r * 0.16, 0.2, 1.3)
  ctx.stroke()
}

function drawJellyfish(
  ctx: CanvasRenderingContext2D,
  r: number,
  sp: FishSpecies,
  phase: number,
) {
  const pulse = 1 + Math.sin(phase * 0.9) * 0.08
  // Tentacles
  ctx.strokeStyle = sp.finColor
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  for (let i = -2; i <= 2; i++) {
    const sx = i * (r * 0.24)
    ctx.beginPath()
    ctx.moveTo(sx, r * 0.05)
    ctx.quadraticCurveTo(
      sx + Math.sin(phase + i) * 10,
      r * 0.65,
      sx + Math.cos(phase + i) * 8,
      r * 1.15,
    )
    ctx.stroke()
  }
  // Translucent bell
  ctx.fillStyle = sp.bodyColor
  ctx.globalAlpha = 0.85
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.82 * pulse, Math.PI, 0)
  ctx.quadraticCurveTo(r * 0.5, r * 0.22, 0, r * 0.12)
  ctx.quadraticCurveTo(-r * 0.5, r * 0.22, -r * 0.82 * pulse, 0)
  ctx.fill()
  ctx.globalAlpha = 1

  // Cute eyes
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(-r * 0.22, -r * 0.22, 3.5, 0, Math.PI * 2)
  ctx.arc(r * 0.22, -r * 0.22, 3.5, 0, Math.PI * 2)
  ctx.fill()
}

function drawTurtle(
  ctx: CanvasRenderingContext2D,
  r: number,
  sp: FishSpecies,
  wag: number,
) {
  // Flippers
  ctx.fillStyle = sp.finColor
  ctx.save()
  ctx.rotate(wag * 0.9)
  ctx.beginPath()
  ctx.ellipse(r * 0.2, -r * 0.78, r * 0.34, r * 0.18, 0.5, 0, Math.PI * 2)
  ctx.ellipse(r * 0.2, r * 0.78, r * 0.34, r * 0.18, -0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Head
  ctx.fillStyle = sp.finColor
  ctx.beginPath()
  ctx.arc(r * 0.95, 0, r * 0.32, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(r * 1.04, -r * 0.1, 3.5, 0, Math.PI * 2)
  ctx.fill()

  // Shell
  ctx.fillStyle = sp.accentColor
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 0.86, r * 0.68, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = sp.bodyColor
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 0.62, r * 0.48, 0, 0, Math.PI * 2)
  ctx.fill()
}

function drawManta(
  ctx: CanvasRenderingContext2D,
  r: number,
  sp: FishSpecies,
  wag: number,
) {
  const wing = 1 + wag * 0.45
  ctx.fillStyle = sp.bodyColor
  ctx.beginPath()
  ctx.moveTo(r * 0.95, 0)
  ctx.quadraticCurveTo(r * 0.2, -r * 1.2 * wing, -r * 0.55, -r * 0.35)
  ctx.lineTo(-r * 1.35, 0)
  ctx.lineTo(-r * 0.55, r * 0.35)
  ctx.quadraticCurveTo(r * 0.2, r * 1.2 * wing, r * 0.95, 0)
  ctx.fill()

  ctx.fillStyle = sp.accentColor
  ctx.globalAlpha = 0.55
  ctx.beginPath()
  ctx.ellipse(r * 0.1, 0, r * 0.48, r * 0.26, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1

  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(r * 0.52, -r * 0.18, 4.5, 0, Math.PI * 2)
  ctx.arc(r * 0.52, r * 0.18, 4.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(r * 0.56, -r * 0.18, 2.3, 0, Math.PI * 2)
  ctx.arc(r * 0.56, r * 0.18, 2.3, 0, Math.PI * 2)
  ctx.fill()
}

function drawSeahorse(
  ctx: CanvasRenderingContext2D,
  r: number,
  sp: FishSpecies,
  wag: number,
) {
  ctx.fillStyle = sp.bodyColor
  // Belly
  ctx.beginPath()
  ctx.ellipse(0, r * 0.08, r * 0.45, r * 0.65, -0.15, 0, Math.PI * 2)
  ctx.fill()
  // Head & snout
  ctx.beginPath()
  ctx.arc(r * 0.12, -r * 0.56, r * 0.34, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillRect(r * 0.28, -r * 0.62, r * 0.42, r * 0.18)
  // Curly tail
  ctx.strokeStyle = sp.bodyColor
  ctx.lineWidth = r * 0.22
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(-r * 0.08, r * 0.74, r * 0.26, -0.5, Math.PI * 1.15 + wag * 0.4)
  ctx.stroke()
  // Eye
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(r * 0.2, -r * 0.62, r * 0.14, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(r * 0.23, -r * 0.62, r * 0.07, 0, Math.PI * 2)
  ctx.fill()
}

function drawWhale(
  ctx: CanvasRenderingContext2D,
  r: number,
  sp: FishSpecies,
  wag: number,
  elapsed: number,
) {
  // Tail
  ctx.save()
  ctx.translate(-r * 1.05, 0)
  ctx.rotate(wag * 0.7)
  ctx.fillStyle = sp.finColor
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.quadraticCurveTo(-r * 0.55, -r * 0.65, -r * 0.78, -r * 0.4)
  ctx.quadraticCurveTo(-r * 0.35, 0, -r * 0.78, r * 0.4)
  ctx.quadraticCurveTo(-r * 0.55, r * 0.65, 0, 0)
  ctx.fill()
  ctx.restore()

  // Main body
  ctx.fillStyle = sp.bodyColor
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 1.2, r * 0.76, 0, 0, Math.PI * 2)
  ctx.fill()

  // Cream belly
  ctx.fillStyle = sp.accentColor
  ctx.beginPath()
  ctx.ellipse(r * 0.15, r * 0.35, r * 0.85, r * 0.34, 0, 0, Math.PI * 2)
  ctx.fill()

  // Little crown on top
  ctx.fillStyle = '#fef08a'
  ctx.beginPath()
  ctx.moveTo(r * 0.1, -r * 0.72)
  ctx.lineTo(r * 0.22, -r * 1.05)
  ctx.lineTo(r * 0.36, -r * 0.82)
  ctx.lineTo(r * 0.5, -r * 1.05)
  ctx.lineTo(r * 0.6, -r * 0.72)
  ctx.closePath()
  ctx.fill()

  // Eye & happy blush
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(r * 0.68, -r * 0.1, 5.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(251, 113, 133, 0.55)'
  ctx.beginPath()
  ctx.ellipse(r * 0.55, r * 0.14, 8, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Sparkle around golden whale
  const spAng = elapsed * 2.5
  drawStar(ctx, Math.cos(spAng) * r * 1.15, Math.sin(spAng) * r * 0.8, 7, 4, '#fef08a')
}

function drawCannon(ctx: CanvasRenderingContext2D, engine: FishEngine) {
  const s = engine.state
  const cx = engine.cannonX
  const cy = engine.cannonY
  const tier = CANNON_TIERS[s.cannonTier - 1]
  const recoil = s.cannonRecoil * 9

  ctx.save()
  ctx.translate(cx, cy)

  // Turret base dome
  const baseGrad = ctx.createLinearGradient(0, -26, 0, 34)
  baseGrad.addColorStop(0, '#38bdf8')
  baseGrad.addColorStop(1, '#0369a1')
  ctx.fillStyle = baseGrad
  ctx.beginPath()
  ctx.arc(0, 6, 44, Math.PI, 0)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'
  ctx.lineWidth = 3
  ctx.stroke()

  // Rotating bubble barrel
  ctx.save()
  ctx.rotate(s.cannonAngle + Math.PI / 2)
  ctx.translate(0, recoil)

  const bw = 20 + s.cannonTier * 4
  const bh = 48 + s.cannonTier * 4
  ctx.fillStyle = tier.color
  ctx.beginPath()
  ctx.roundRect(-bw / 2, -bh, bw, bh, 10)
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.stroke()

  // Muzzle ring
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(-bw / 2 - 4, -bh - 5, bw + 8, 12, 6)
  ctx.fill()
  ctx.restore()

  // Center jewel badge showing tier
  ctx.fillStyle = tier.color
  ctx.beginPath()
  ctx.arc(0, 0, 17, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.fillStyle = '#0f172a'
  ctx.font = '900 15px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(s.cannonTier), 0, 1)

  ctx.restore()
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  points: number,
  color: string,
) {
  const innerR = outerR * 0.48
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR
    const a = (i * Math.PI) / points - Math.PI / 2
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}
