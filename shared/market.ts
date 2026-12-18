import { formatEther, parseEther } from 'viem'

export const symbol = 'ETHUSDT'
export const symbols = [symbol, 'BTCUSDT', 'SOLUSDT'] as const
export type Pair = (typeof symbols)[number]
export type Side = 'UP' | 'DOWN'
export type Tick = { timestamp: number; price: number }
export interface Round {
  symbol: Pair
  id: number
  start: number
  lock: number
  close: number
  status: 'ACTIVE' | 'LOCKED' | 'RESOLVED' | 'CANCELLED'
  lockPrice: number | null
  closePrice: number | null
  up: string
  down: string
}
export interface Position {
  round: Round
  side: Side
  amount: string
  claimed: boolean
  tx?: string
}
export interface Snapshot {
  symbol: Pair
  now: number
  mode: 'demo' | 'sepolia'
  contract?: `0x${string}` | undefined
  active?: Round | undefined
  locked?: Round | undefined
  ticks: Tick[]
  history: Round[]
}

export function stake(value: unknown) {
  if (typeof value !== 'string' || !/^\d{1,9}(?:\.\d{1,18})?$/.test(value)) return null
  const amount = parseEther(value)
  return amount >= 10n ** 15n ? amount : null
}

export function split(r: Round) {
  const up = parseEther(r.up),
    down = parseEther(r.down)
  const pool = up + down
  const fee = r.status === 'CANCELLED' ? 0n : (pool * 3n) / 100n
  return { up, down, pool, fee, ratio: pool ? Number((1000n * up) / pool) / 10 : 50 }
}

export function winner(r: Round): Side | null {
  if (!r.lockPrice || !r.closePrice || r.closePrice === r.lockPrice || r.status === 'CANCELLED')
    return null
  return r.closePrice > r.lockPrice ? 'UP' : 'DOWN'
}

export function payout({ round, side, amount }: Position): bigint | null {
  if (round.status === 'CANCELLED') return parseEther(amount)
  if (round.status !== 'RESOLVED') return null
  if (winner(round) !== side) return 0n
  const { up, down, pool, fee } = split(round)
  const winning = side === 'UP' ? up : down
  return (parseEther(amount) * (pool - fee)) / winning
}

export function addStake(round: Round, side: Side, amount: bigint) {
  const field = side === 'UP' ? 'up' : 'down'
  round[field] = formatEther(parseEther(round[field]) + amount)
}
