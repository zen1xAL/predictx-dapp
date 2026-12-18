import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { http, createTestClient, createWalletClient, createPublicClient, parseEther } from 'viem'
import { sepolia } from 'viem/chains'
import assert from 'node:assert/strict'
import { Oracle } from '../dist/server/oracle.js'
import { payout } from '../dist/shared/market.js'

const require = createRequire(import.meta.url)
const artifact = require('../contracts/out/PredictXPool.sol/PredictXPool.json')
const db = new URL(process.env.TEST_DATABASE_URL)
if (!['localhost', '127.0.0.1'].includes(db.hostname)) throw Error('Use local test PostgreSQL')
db.searchParams.set('schema', 'predictx_' + randomUUID().replaceAll('-', ''))
process.env.DATABASE_URL = db.href
execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], {
  stdio: 'inherit',
})
const binary =
  process.platform === 'win32' ? 'node_modules/@foundry-rs/anvil-win32-amd64/bin/anvil.exe' : 'anvil'
const server = spawn(
  binary,
  ['--chain-id', '11155111', '--host', '127.0.0.1', '--port', '18565', '--silent'],
  { windowsHide: true, stdio: 'ignore' },
)
async function test() {
  await new Promise((resolve) => setTimeout(resolve, 1000))
  assert.equal(server.exitCode, null, 'Anvil could not start')
  process.env.ORACLE_PRIVATE_KEY = generatePrivateKey()
  process.env.SEPOLIA_RPC_URL = 'http://127.0.0.1:18565'
  const config = { transport: http(process.env.SEPOLIA_RPC_URL), chain: sepolia }
  const t = createTestClient({ ...config, mode: 'anvil' })
  const c = createPublicClient(config)
  const oracle = privateKeyToAccount(process.env.ORACLE_PRIVATE_KEY)
  const accounts = [
    oracle,
    privateKeyToAccount(generatePrivateKey()),
    privateKeyToAccount(generatePrivateKey()),
  ]
  for (const account of accounts)
    await t.setBalance({ address: account.address, value: parseEther('5') })
  const [owner, up, down] = accounts.map((account) => createWalletClient({ ...config, account }))
  const receipt = async (hash) => {
    const r = await c.waitForTransactionReceipt({ hash: await hash })
    assert.equal(r.status, 'success')
    return r
  }
  const deployment = await receipt(
    owner.deployContract({
      abi: artifact.abi,
      bytecode: artifact.bytecode.object,
      args: [oracle.address],
    }),
  )
  const address = (process.env.POOL_ADDRESS = deployment.contractAddress)
  process.env.DEPLOY_BLOCK = deployment.blockNumber.toString()
  const live = new Oracle()
  const write = (w, functionName, args, value = 0n) =>
    receipt(w.writeContract({ address, abi: artifact.abi, functionName, args, value }))
  try {
    await live.storage.init(address)
    const lock = (await c.getBlock()).timestamp + 100n
    await write(owner, 'openRound', [lock, lock + 60n])
    const commit = await write(up, 'commitPosition', [1n, true], parseEther('0.04'))
    const second = await write(down, 'commitPosition', [1n, false], parseEther('0.02'))
    await t.mine({ blocks: 1 })
    await live.sync()
    assert.equal(live.rounds[0].up, '0.04')
    await t.setNextBlockTimestamp({ timestamp: lock })
    await write(owner, 'lockRound', [1n, 300000000000n])
    await t.setNextBlockTimestamp({ timestamp: lock + 60n })
    await write(owner, 'resolve', [1n, 301000000000n])
    await t.mine({ blocks: 1 })
    await live.sync()
    const addressUp = up.account.address.toLowerCase()
    assert.equal(payout((await live.storage.positions(addressUp))[0]), parseEther('0.0582'))
    const claim = await write(up, 'claimWinnings', [1n])
    await t.mine({ blocks: 1 })
    await live.sync()
    const check = async (store) => {
      const positions = await store.positions(addressUp)
      assert.equal(positions.length, 1)
      assert.equal(positions[0].claimed, true)
      assert.equal(positions[0].round.status, 'RESOLVED')
      const saved = await store.db.position.findFirstOrThrow({ where: { user: { address: addressUp } } })
      assert.equal(saved.claimAmount.toString(), '0.0582')
    }
    await check(live.storage)
    const replay = new Oracle()
    await replay.storage.init(address)
    await replay.sync()
    await check(replay.storage)
    await replay.stop()
    for (const tx of [commit, second, claim]) assert.ok(tx.gasUsed < 65000n)
    console.log({
      result: 'verified confirmed logs, payout, postgres replay',
      commitGas: commit.gasUsed,
      downGas: second.gasUsed,
      claimGas: claim.gasUsed,
    })
  } finally {
    await live.stop()
  }
}
await test().finally(() => server.kill())
