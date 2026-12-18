import { BadRequestException, ConflictException } from '@nestjs/common'
import { formatEther, parseEther } from 'viem'
import { addStake, payout, Pair, Position, Round, Side, stake, Tick } from '../shared/market'

const span = 60_000
const settings = {
  ETHUSDT: { base: 3278, seed: 1143, volatility: 0.0011, offset: 8420 },
  BTCUSDT: { base: 95600, seed: 6869, volatility: 0.00076, offset: 1420 },
  SOLUSDT: { base: 174, seed: 784, volatility: 0.0015, offset: 5720 },
}
export type Accounts = Map<string, { balance: bigint; positions: Position[] }>

export class Demo {
  readonly rounds: Round[] = []
  readonly ticks: Tick[] = []
  private seed: number
  private price: number
  private cursor: number

  constructor(
    now = Date.now(),
    readonly symbol: Pair = 'ETHUSDT',
    private accounts: Accounts = new Map(),
  ) {
    this.price = settings[symbol].base
    this.seed = settings[symbol].seed
    this.cursor = Math.floor(now / 1000) * 1000 - 1220000
    this.advance(now)
  }

  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 2 ** 32
  }

  advance(now: number) {
    while (this.cursor + 1000 <= now) {
      const timestamp = (this.cursor += 1000)
      const { base, volatility, offset } = settings[this.symbol]
      this.price += (this.random() - 0.5) * base * volatility + (base - this.price) * 0.006
      const price = Math.round(this.price * 100) / 100
      this.ticks.push({ timestamp, price })
      if (this.ticks.length > 6100) this.ticks.shift()
      const [active, locked] = this.rounds
      if (!active || timestamp >= active.lock) {
        if (locked) {
          locked.closePrice = price
          locked.status = price === locked.lockPrice ? 'CANCELLED' : 'RESOLVED'
        }
        if (active) {
          active.lockPrice = price
          active.status = 'LOCKED'
        }
        this.rounds.unshift({
          id: (active?.id ?? offset) + 1,
          symbol: this.symbol,
          start: timestamp,
          lock: timestamp + span,
          close: timestamp + 2 * span,
          up: (1 + this.random() * 2).toFixed(3),
          down: (1 + this.random() * 2).toFixed(3),
          lockPrice: null,
          closePrice: null,
          status: 'ACTIVE',
        })
        if (this.rounds.length > 100) this.rounds.pop()
      } else if (timestamp % 4000 === 0) {
        addStake(
          active,
          this.random() > 0.5 ? 'UP' : 'DOWN',
          parseEther((this.random() * 0.15).toFixed(3)),
        )
      }
    }
  }

  account(id: string) {
    const account = this.accounts.get(id) ?? { balance: parseEther('1'), positions: [] }
    this.accounts.set(id, account)
    return account
  }

  commit(id: string, roundId: number, side: Side, value: unknown, now = Date.now()) {
    this.advance(now)
    const round = this.rounds[0],
      amount = stake(value)
    if (round.id !== roundId || now >= round.lock) throw new ConflictException('Приём завершён')
    if (!amount || (side !== 'UP' && side !== 'DOWN'))
      throw new BadRequestException('Проверьте сумму и направление')
    const account = this.account(id)
    if (account.balance < amount) throw new BadRequestException('Недостаточно средств')
    if (account.positions.some((p) => p.round.symbol === this.symbol && p.round.id === round.id))
      throw new ConflictException('Прогноз уже принят')
    account.balance -= amount
    addStake(round, side, amount)
    account.positions.unshift({ round, side, amount: formatEther(amount), claimed: false })
  }

  claim(id: string, roundId: number) {
    const account = this.account(id)
    const p = account.positions.find((p) => p.round.symbol === this.symbol && p.round.id === roundId)
    const reward = p && payout(p)
    if (!p || p.claimed || !reward) throw new ConflictException('Нет доступной выплаты')
    p.claimed = true
    account.balance += reward
  }
}
