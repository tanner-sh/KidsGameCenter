export type LudoState = {
  version: number
  size?: number
  rolls?: number
  energy?: number
  round?: { id: string; seconds: number }
  face?: number
  level: number
  mode: 'race' | 'coop'
  theme?: string
  seed: number
  players: {
    color: number
    name: string
    avatar: string
    ship?: string
    ai: number
    pos: number[]
    shield?: boolean[]
    stars?: number
    boost?: boolean
    from?: number
    helps?: number
    landingShield?: boolean
    rank: number
    stuck: number
  }[]
  turn: number
  roll: number
  sixes: number
  phase: 'roll' | 'move' | 'done'
  finished: number
  captures: number
  moves: number
  result: { coop?: boolean; order: number[] } | null
}

export type RoomView = {
  roundId?: string
  size: number
  code: string
  host: boolean
  level: number
  mode: 'race' | 'coop'
  theme?: string
  status: 'waiting' | 'playing'
  seq: number
  events: any[]
  members: { index: number; name: string; avatar: string; ship?: string; ai: number; mine: boolean }[]
  mySeats: number[]
  state: LudoState | null
}
