import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  parseUnits,
  formatUnits,
  type Hex,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'
import { addStake, Round, Tick } from '../shared/market'
import { abi } from '../shared/pool'
import { Storage } from './storage'

function required(name: string) {
  const value = process.env[name]
  if (!value) throw Error('Missing ' + name)
  return value
}

export function parseTrade(data: string, now: number, last?: Tick): Tick | null {
  try {
    const { s, p, T } = JSON.parse(data)
    if (
      s !== 'ETHUSDT' ||
      typeof p !== 'string' ||
      !/^\d+(\.\d{1,8})?$/.test(p) ||
      !Number.isSafeInteger(T) ||
      Math.abs(T - now) > 5000 ||
      Number(p) <= 0 ||
      Number(p) > 1e7 ||
      (last &&
        (T < last.timestamp ||
          (T - last.timestamp < 5000 && Math.abs(Number(p) / last.price - 1) > 0.1)))
    )
      return null
    return { timestamp: T, price: Number(p) }
  } catch {
    return null
  }
}

export class Oracle {
  readonly storage = new Storage()
  readonly address = getAddress(required('POOL_ADDRESS'))
  readonly ticks: Tick[] = []
  rounds: Round[] = []
  private cursor = BigInt(required('DEPLOY_BLOCK'))
  private chain = { chain: sepolia, transport: http(required('SEPOLIA_RPC_URL')) }
  private client = createPublicClient(this.chain)
  private signer = createWalletClient({
    ...this.chain,
    account: privateKeyToAccount(required('ORACLE_PRIVATE_KEY') as Hex),
  })
  private socket?: WebSocket
  private timer?: NodeJS.Timeout
  private stopped = false
  private retry = 1000

  async start() {
    if (
      (await this.client.getChainId()) !== sepolia.id ||
      (await this.client.readContract({ address: this.address, abi, functionName: 'owner' })) !==
        this.signer.account.address
    )
      throw Error('Wrong network or oracle address')
    await this.storage.init(this.address)
    this.stream()
    await this.sync()
    this.loop()
  }

  stop() {
    this.stopped = true
    clearTimeout(this.timer)
    this.socket?.close()
    return this.storage.db.$disconnect()
  }

  private stream() {
    if (this.stopped) return
    const socket = (this.socket = new WebSocket('wss://stream.binance.com:9443/ws/ethusdt@trade'))
    socket.onmessage = ({ data }) => {
      const tick = parseTrade(String(data), Date.now(), this.ticks.at(-1))
      if (!tick) return
      this.retry = 1000
      this.ticks.push(tick)
      while (this.ticks[0].timestamp < tick.timestamp - 1200000) this.ticks.shift()
    }
    socket.onerror = () => socket.close()
    socket.onclose = () => {
      if (!this.stopped) setTimeout(() => this.stream(), this.retry)
      this.retry = Math.min(30000, this.retry * 2)
    }
  }

  // Replay confirmed events from the deployment block. Upserts make retries idempotent.
  private async sync() {
    const end = (await this.client.getBlockNumber({ cacheTime: 0 })) - 1n
    while (this.cursor <= end) {
      const toBlock = this.cursor + 999n < end ? this.cursor + 999n : end
      const logs = await this.client.getContractEvents({
        address: this.address,
        abi,
        fromBlock: this.cursor,
        toBlock,
        strict: true,
      })
      const rounds = this.rounds.slice()
      for (const log of logs) {
        const id = Number(log.args.id)
        if (log.eventName === 'Opened') {
          const { start, lock, close } = log.args
          const round: Round = {
            symbol: 'ETHUSDT',
            id,
            start: Number(start) * 1000,
            lock: Number(lock) * 1000,
            close: Number(close) * 1000,
            status: 'ACTIVE',
            lockPrice: null,
            closePrice: null,
            up: '0',
            down: '0',
          }
          rounds.unshift(round)
          await this.storage.save(round)
          continue
        }
        const index = rounds.findIndex((r) => r.id === id)
        if (index < 0) throw Error('Missing Opened event. Check DEPLOY_BLOCK')
        const r = (rounds[index] = { ...rounds[index] })
        if (log.eventName === 'PositionCommitted' || log.eventName === 'Claimed') {
          if (log.eventName === 'PositionCommitted')
            addStake(r, log.args.up ? 'UP' : 'DOWN', log.args.amount)
          await this.storage.save(r, { ...log.args, tx: log.transactionHash })
        } else {
          const price = Number(formatUnits(log.args.price, 8)) || null
          if (log.eventName === 'Locked') {
            r.lockPrice = price
            r.status = 'LOCKED'
          } else {
            r.closePrice = price
            r.status = log.args.cancelled ? 'CANCELLED' : 'RESOLVED'
          }
          await this.storage.save(r)
        }
      }
      this.rounds = rounds
      this.cursor = toBlock + 1n
    }
  }

  private async act() {
    const now = Date.now()
    const config = { address: this.address, abi }
    for (const r of this.rounds) {
      if (r.status !== 'ACTIVE' && r.status !== 'LOCKED') continue
      if (now >= r.close + 900000)
        return this.signer.writeContract({
          ...config,
          functionName: 'cancelExpired',
          args: [BigInt(r.id)],
        })
      const lock = r.status === 'ACTIVE'
      const boundary = lock ? r.lock : r.close
      if (now < boundary || (lock && now >= r.close)) continue
      const tick = this.ticks.find((t) => t.timestamp >= boundary && t.timestamp < boundary + 5000)
      if (tick)
        return this.signer.writeContract({
          ...config,
          functionName: lock ? 'lockRound' : 'resolve',
          args: [BigInt(r.id), parseUnits(tick.price.toFixed(8), 8)],
        })
    }
    if (now - (this.ticks.at(-1)?.timestamp ?? 0) < 5000 && !this.rounds.some((r) => r.lock > now)) {
      const lock = BigInt(Math.floor(now / 1000) + 300)
      return this.signer.writeContract({
        ...config,
        functionName: 'openRound',
        args: [lock, lock + 300n],
      })
    }
  }

  private async loop() {
    try {
      await this.sync()
      const hash = await this.act()
      if (hash) await this.client.waitForTransactionReceipt({ hash, confirmations: 2 })
    } catch {
      console.warn('Oracle update failed. Retrying in 3 seconds.')
    }
    if (!this.stopped) this.timer = setTimeout(() => this.loop(), 3000)
  }
}
