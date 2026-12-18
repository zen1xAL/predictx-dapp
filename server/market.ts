import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  UseGuards,
  Query,
  ForbiddenException,
  NotFoundException,
  Param,
  Injectable,
} from '@nestjs/common'
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets'
import { Server, Socket } from 'socket.io'
import { formatEther } from 'viem'
import { Snapshot, Side, split, symbol, symbols, Pair } from '../shared/market'
import { Auth, live, origin, Session } from './auth'
import { Demo, Accounts } from './demo'
import { Oracle } from './oracle'

@Injectable()
export class Market {
  private engines = new Map<string, Demo | Oracle>()
  constructor() {
    if (live) this.engines.set(symbol, new Oracle())
    else {
      const accounts: Accounts = new Map()
      const now = Date.now()
      for (const pair of symbols) this.engines.set(pair, new Demo(now, pair, accounts))
    }
  }
  pairs() {
    return symbols.filter((pair) => this.engines.has(pair))
  }
  engine(pair: string = symbol) {
    const engine = this.engines.get(pair)
    if (!engine) throw new NotFoundException('Рынок не найден')
    return engine
  }
  async onModuleInit() {
    const engine = this.engine()
    if (engine instanceof Oracle) await engine.start()
  }
  onModuleDestroy() {
    const engine = this.engine()
    if (engine instanceof Oracle) return engine.stop()
  }
  demo(pair?: string) {
    const engine = this.engine(pair)
    if (!(engine instanceof Demo)) throw new ForbiddenException()
    return engine
  }
  history(pair?: string) {
    return this.engine(pair).rounds.filter((r) => r.status === 'RESOLVED' || r.status === 'CANCELLED')
  }
  replay(pair: string, id: number) {
    const round = this.history(pair).find((r) => r.id === id)
    if (!round) throw new NotFoundException('Раунд не найден')
    const ticks = this.engine(pair).ticks.filter(
      (t) => t.timestamp > round.lock && t.timestamp < round.close,
    )
    if (round.lockPrice !== null) ticks.unshift({ timestamp: round.lock, price: round.lockPrice })
    if (round.closePrice !== null) ticks.push({ timestamp: round.close, price: round.closePrice })
    return { round, ticks }
  }
  snapshot(pair: Pair = symbol): Snapshot {
    const now = Date.now()
    const engine = this.engine(pair)
    const { rounds, ticks } = engine
    if (engine instanceof Demo) engine.advance(now)
    return {
      now,
      symbol: pair,
      mode: live ? 'sepolia' : 'demo',
      contract: engine instanceof Oracle ? engine.address : undefined,
      active: rounds.find((r) => r.status === 'ACTIVE' && r.lock > now),
      locked: rounds.find((r) => r.status === 'LOCKED'),
      ticks: ticks.length
        ? ticks
            .filter(
              (t, i) =>
                i === ticks.length - 1 ||
                Math.floor(t.timestamp / 1000) !== Math.floor(ticks[i + 1].timestamp / 1000),
            )
            .slice(-1200)
        : [],
      history: this.history(pair).slice(0, 20),
    }
  }
}

@Controller('api/v1')
export class Api {
  constructor(
    private market: Market,
    private auth: Auth,
  ) {}
  @Get('markets') markets() {
    return this.market
      .pairs()
      .map((symbol) => ({ symbol, minimum: '0.001', fee: 3, mode: live ? 'sepolia' : 'demo' }))
  }
  @Get('rounds/active') active(@Query('symbol') pair: Pair = symbol) {
    return this.market.snapshot(pair)
  }
  @Get('rounds/history') history(@Query('page') page = '1', @Query('symbol') pair: Pair = symbol) {
    const offset = Math.max(0, Math.floor(Number(page) || 1) - 1) * 20
    return this.market.history(pair).slice(offset, offset + 20)
  }
  @Get('rounds/:symbol/:id') replay(@Param('symbol') pair: string, @Param('id') id: string) {
    return this.market.replay(pair, Number(id))
  }
  @Post('auth/nonce') nonce(@Body('address') address: string) {
    return this.auth.nonce(address)
  }
  @Post('auth/verify') verify(
    @Body() body: { address: string; nonce: string; signature: `0x${string}` },
  ) {
    return this.auth.verify(body.address, body.nonce, body.signature)
  }
  @Post('auth/demo') guest() {
    return this.auth.demo()
  }
  @UseGuards(Auth) @Get('user/positions') async positions(@Req() req: Session) {
    const engine = this.market.engine()
    if (engine instanceof Oracle) return { positions: await engine.storage.positions(req.user) }
    const { positions, balance } = engine.account(req.user)
    return { positions, balance: formatEther(balance) }
  }
  @UseGuards(Auth) @Post('demo/commit') commit(
    @Req() req: Session,
    @Body() body: { symbol?: string; id: number; side: Side; amount: string },
  ) {
    this.market.demo(body.symbol).commit(req.user, body.id, body.side, body.amount)
    return this.positions(req)
  }
  @UseGuards(Auth) @Post('demo/claim') claim(
    @Req() req: Session,
    @Body('id') id: number,
    @Body('symbol') pair: string,
  ) {
    this.market.demo(pair).claim(req.user, id)
    return this.positions(req)
  }
}

@WebSocketGateway({ cors: { origin: origin.origin }, transports: ['websocket'] })
export class Feed {
  @WebSocketServer() server!: Server
  private timer?: NodeJS.Timeout
  private states = new Map<Pair, { price: string; ratio: string; phase: string }>()
  constructor(private market: Market) {}
  @SubscribeMessage('subscribe:market')
  subscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: { symbol?: string }) {
    for (const pair of this.market.pairs()) {
      if (body?.symbol !== pair && body?.symbol !== '*') continue
      socket.join(pair)
      socket.emit('snapshot', this.market.snapshot(pair))
    }
  }
  afterInit() {
    this.timer = setInterval(() => this.market.pairs().forEach((pair) => this.send(pair)), 50)
  }
  onModuleDestroy() {
    clearInterval(this.timer)
  }
  private send(symbol: Pair) {
    const state = this.states.get(symbol) ?? { price: '', ratio: '', phase: '' }
    this.states.set(symbol, state)
    const engine = this.market.engine(symbol)
    if (engine instanceof Demo) engine.advance(Date.now())
    const tick = engine.ticks.at(-1)
    const target = this.server.to(symbol)
    const key = tick && tick.timestamp + ':' + tick.price
    if (tick && key && state.price !== key) {
      state.price = key
      target.emit('price:tick', { symbol, ...tick })
    }
    const active = engine.rounds[0]
    if (!active) return
    const phase = engine.rounds
      .slice(0, 4)
      .map((r) => r.id + r.status)
      .join(',')
    if (phase !== state.phase) {
      state.phase = phase
      for (const r of engine.rounds.slice(0, 3)) target.emit('round:phase', { ...r, roundId: r.id })
      target.emit('snapshot', this.market.snapshot(symbol))
    }
    const ratio = active.id + ':' + active.up + ':' + active.down
    if (state.ratio !== ratio) {
      state.ratio = ratio
      target.emit('pool:ratio', {
        symbol,
        roundId: active.id,
        upTotal: active.up,
        downTotal: active.down,
        ratio: split(active).ratio,
      })
    }
  }
}
