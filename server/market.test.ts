import 'reflect-metadata'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { parseEther } from 'viem'
import { Auth } from './auth'
import { Demo } from './demo'
import { parseTrade } from './oracle'
import { bootstrap } from './main'
import { payout, Position, stake, symbol } from '../shared/market'

test('exact wei and pari-mutuel rounding', () => {
  for (const invalid of ['1e5', '-2', '0.00099', '1.0000000000000000001', null, []])
    assert.equal(stake(invalid), null)
  assert.equal(stake('0.001'), 10n ** 15n)
  const demo = new Demo()
  const p: Position = {
    side: 'UP',
    amount: '1',
    claimed: false,
    round: { ...demo.rounds[2], status: 'RESOLVED', up: '3', down: '1', lockPrice: 2, closePrice: 3 },
  }
  assert.equal(payout(p), parseEther('3.88') / 3n)
  assert.equal(payout({ ...p, side: 'DOWN' }), 0n)
  p.round.status = 'CANCELLED'
  assert.equal(payout(p), parseEther('1'))
})
test('demo rejects late and duplicate orders, pays once', () => {
  const now = Date.now(),
    demo = new Demo(now),
    r = demo.rounds[0]
  demo.commit('a', r.id, 'UP', '0.05', now)
  demo.commit('b', r.id, 'DOWN', '0.05', now)
  assert.throws(() => demo.commit('a', r.id, 'UP', '0.1', now))
  assert.throws(() => demo.claim('a', r.id))
  assert.throws(() => demo.commit('c', r.id, 'UP', '0.1', r.lock))
  assert.equal(r.status, 'LOCKED')
  demo.advance(r.close)
  const user = Number(r.closePrice) >= Number(r.lockPrice) ? 'a' : 'b'
  demo.claim(user, r.id)
  assert.throws(() => demo.claim(user, r.id))
  assert.ok(demo.account(user).balance > parseEther('0.95'))
})
test('SIWE challenge cannot be reused or signed by a different address', async () => {
  const auth = new Auth(),
    account = privateKeyToAccount(generatePrivateKey())
  const { nonce, message } = auth.nonce(account.address)
  const sig = await account.signMessage({ message })
  assert.ok((await auth.verify(account.address, nonce, sig)).token)
  await assert.rejects(auth.verify(account.address, nonce, sig))
  const next = auth.nonce(account.address)
  await assert.rejects(
    auth.verify(
      account.address,
      next.nonce,
      await privateKeyToAccount(generatePrivateKey()).signMessage({ message: next.message }),
    ),
  )
})
test('oracle rejects stale, malformed and anomalous trades', () => {
  const data = JSON.stringify({ s: symbol, p: '3000.15', T: 10000 })
  assert.equal(parseTrade(data, 10000)?.price, 3000.15)
  assert.equal(parseTrade(data, 16000), null)
  assert.equal(parseTrade(data, 10000, { timestamp: 9900, price: 1000 }), null)
  assert.equal(parseTrade('bad', 10000), null)
})
test('HTTP + WebSocket + demo position lifecycle', { timeout: 12000 }, async (t) => {
  const app = await bootstrap(0)
  const host = await app.getUrl(),
    url = host + '/api/v1'
  const socket = io(host, { transports: ['websocket'] })
  t.after(async () => {
    socket.disconnect()
    await app.close()
  })
  socket.emit('subscribe:market', { symbol })
  const snapshot = await new Promise<{ ticks: unknown[] }>((resolve) => socket.once('snapshot', resolve))
  assert.ok(snapshot.ticks.length)
  const tick = await new Promise<{ symbol: string }>((resolve) => socket.once('price:tick', resolve))
  assert.equal(tick.symbol, symbol)
  assert.equal((await fetch(url + '/user/positions')).status, 403)
  const { token } = await (await fetch(url + '/auth/demo', { method: 'POST' })).json()
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
  const { active } = await (await fetch(url + '/rounds/active')).json()
  const post = (amount: string) =>
    fetch(url + '/demo/commit', {
      headers,
      method: 'POST',
      body: JSON.stringify({ id: active.id, amount, side: 'UP' }),
    })
  assert.equal((await post('0')).status, 400)
  const result = await post('0.1')
  assert.equal(result.status, 201)
  assert.equal((await result.json()).balance, '0.9')
  assert.equal((await post('0.1')).status, 409)
  const { active: btc } = await (await fetch(url + '/rounds/active?symbol=BTCUSDT')).json()
  assert.equal(btc.symbol, 'BTCUSDT')
  const order = async (id: number) =>
    fetch(url + '/demo/commit', {
      headers,
      method: 'POST',
      body: JSON.stringify({ symbol: 'BTCUSDT', id, side: 'DOWN', amount: '0.2' }),
    })
  assert.equal((await order(active.id)).status, 409)
  assert.equal((await order(btc.id)).status, 201)
  const overview = await (await fetch(url + '/user/positions', { headers })).json()
  assert.equal(overview.balance, '0.7')
  assert.equal(overview.positions[0].round.symbol, 'BTCUSDT')
  const [recent] = await (await fetch(url + '/rounds/history?symbol=SOLUSDT')).json()
  const record = await (await fetch(url + '/rounds/SOLUSDT/' + recent.id)).json()
  assert.equal(record.ticks.length, 61)
  assert.equal(record.ticks[0].price, recent.lockPrice)
  assert.equal(record.ticks.at(-1).price, recent.closePrice)
  assert.equal((await fetch(url + '/rounds/BTCUSDT/' + recent.id)).status, 404)
  assert.equal((await fetch(url + '/rounds/active?symbol=OTHER')).status, 404)
  assert.equal(overview.positions.length, 2)
})
