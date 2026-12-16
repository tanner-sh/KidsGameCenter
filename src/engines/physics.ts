import Matter from 'matter-js'
import type { GameContext } from '../runtime/context'
export function physics(ctx: GameContext) {
  const engine = Matter.Engine.create()
  ctx.loop.fixed((dt) => Matter.Engine.update(engine, dt * 1000))
  ctx.own(() => {
    Matter.Composite.clear(engine.world, false)
    Matter.Engine.clear(engine)
  })
  return engine
}
