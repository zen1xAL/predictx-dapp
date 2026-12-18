import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { randomBytes, randomUUID } from 'node:crypto'
import { isAddress, verifyMessage } from 'viem'
import { createSiweMessage } from 'viem/siwe'

export const origin = new URL(process.env.WEB_ORIGIN ?? 'http://localhost:3000')
export const live = process.env.MODE === 'sepolia'
const secret = process.env.JWT_SECRET || randomBytes(32)
export interface Session {
  headers: { authorization?: string }
  user: string
}

@Injectable()
export class Auth implements CanActivate {
  private challenges = new Map<string, { message: string; expires: number; address: string }>()
  private jwt = new JwtService({ secret })

  constructor() {
    if (live && (process.env.JWT_SECRET?.length ?? 0) < 32)
      throw Error('JWT_SECRET must have at least 32 characters')
  }

  private session(sub: string) {
    return { token: this.jwt.sign({ sub, live }, { expiresIn: '8h' }) }
  }

  demo() {
    if (live) throw new UnauthorizedException()
    return this.session(randomUUID())
  }

  nonce(address: string) {
    if (typeof address !== 'string' || !isAddress(address)) throw new UnauthorizedException()
    for (const [key, entry] of this.challenges)
      if (entry.expires <= Date.now()) this.challenges.delete(key)
    const nonce = randomBytes(16).toString('hex')
    const expires = Date.now() + 300000
    const message = createSiweMessage({
      address,
      domain: origin.host,
      uri: origin.origin,
      version: '1',
      chainId: 11155111,
      nonce,
      expirationTime: new Date(expires),
    })
    this.challenges.set(nonce, { message, expires, address: address.toLowerCase() })
    return { nonce, message }
  }

  async verify(address: string, nonce: string, signature: `0x${string}`) {
    const challenge = this.challenges.get(nonce)
    this.challenges.delete(nonce)
    if (
      !challenge ||
      challenge.expires <= Date.now() ||
      typeof address !== 'string' ||
      !isAddress(address) ||
      challenge.address !== address.toLowerCase() ||
      !(await verifyMessage({ address, message: challenge.message, signature }).catch(() => false))
    )
      throw new UnauthorizedException()
    return this.session(address.toLowerCase())
  }

  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Session>()
    try {
      const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
      if (!token) return false
      const data = this.jwt.verify<{ sub: string; live: boolean }>(token)
      if (data.live !== live) return false
      req.user = data.sub
      return true
    } catch {
      throw new UnauthorizedException()
    }
  }
}
