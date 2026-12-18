import { PrismaClient, Round as Row } from '@prisma/client'
import { formatEther } from 'viem'
import { Position, Round, symbol } from '../shared/market'

function decode(row: Row): Round {
  return {
    symbol,
    id: Number(row.contractRoundId),
    start: row.startTime.getTime(),
    lock: row.lockTime.getTime(),
    close: row.closeTime.getTime(),
    up: row.totalUp.toString(),
    down: row.totalDown.toString(),
    status: row.status === 'PENDING' ? 'ACTIVE' : row.status,
    lockPrice: row.lockPrice?.toNumber() ?? null,
    closePrice: row.closePrice?.toNumber() ?? null,
  }
}

export class Storage {
  readonly db = new PrismaClient()
  private marketId = ''

  async init(contract: string) {
    const market = await this.db.market.upsert({
      where: { symbol },
      create: { symbol, contract },
      update: {},
    })
    if (market.contract !== contract) throw Error('Use a separate database for each contract')
    this.marketId = market.id
  }

  async save(round: Round, entry?: { user: string; amount: bigint; tx: string; up?: boolean }) {
    const data = {
      marketId: this.marketId,
      roundNumber: round.id,
      contractRoundId: round.id,
      startTime: new Date(round.start),
      lockTime: new Date(round.lock),
      closeTime: new Date(round.close),
      totalUp: round.up,
      totalDown: round.down,
      lockPrice: round.lockPrice,
      closePrice: round.closePrice,
      status: round.status,
    }
    await this.db.$transaction(
      async (db) => {
        const row = await db.round.upsert({
          where: { contractRoundId: round.id },
          create: data,
          update: data,
        })
        if (!entry) return
        const address = entry.user.toLowerCase()
        const user = await db.user.upsert({ where: { address }, create: { address }, update: {} })
        const keys = { roundId: row.id, userId: user.id }
        const where = { roundId_userId: keys }
        const amount = formatEther(entry.amount)
        if (entry.up === undefined) {
          await db.position.update({ where, data: { isClaimed: true, claimAmount: amount } })
        } else {
          await db.position.upsert({
            where,
            create: { ...keys, amount, txHash: entry.tx, side: entry.up ? 'UP' : 'DOWN' },
            update: {},
          })
        }
      },
      { isolationLevel: 'Serializable' },
    )
  }

  async positions(address: string): Promise<Position[]> {
    const rows = await this.db.position.findMany({
      where: { user: { address } },
      include: { round: true },
      orderBy: { round: { closeTime: 'desc' } },
    })
    return rows.map((row) => ({
      round: decode(row.round),
      side: row.side,
      amount: row.amount.toFixed(),
      claimed: row.isClaimed,
      tx: row.txHash,
    }))
  }
}
