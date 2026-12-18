import { useCallback, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import {
  useAccount,
  useBalance,
  useConnect,
  useDisconnect,
  usePublicClient,
  useSignMessage,
  useSwitchChain,
  useWriteContract,
} from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { formatEther, parseEther } from 'viem'
import {
  type Position,
  type Side,
  type Snapshot,
  symbol,
  symbols,
  type Pair,
  type Tick,
} from '../../shared/market'
import { abi } from '../../shared/pool'

export const api = process.env.NEXT_PUBLIC_API ?? 'http://127.0.0.1:4000'
class RequestError extends Error {}

async function request<T>(path: string, token = '', body?: object): Promise<T> {
  const res = await fetch(api + '/api/v1/' + path, {
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  })
  const data = await res.json()
  if (!res.ok) throw new RequestError(res.status === 401 ? 'Войдите снова' : data.message)
  return data
}

type Portfolio = { positions: Position[]; balance?: string }
type Login = { token: string }

export function useMarket() {
  const [markets, setMarkets] = useState<Partial<Record<Pair, Snapshot>>>({})
  const data = markets[symbol]
  const [online, setOnline] = useState(false)
  const [now, setNow] = useState(0)
  const [token, setToken] = useState('')
  const [book, setBook] = useState<Portfolio>({ positions: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { address, chainId } = useAccount()
  const { connectAsync, connectors } = useConnect()
  const { disconnect } = useDisconnect()
  const { switchChainAsync } = useSwitchChain()
  const { signMessageAsync } = useSignMessage()
  const { writeContractAsync } = useWriteContract()
  const client = usePublicClient({ chainId: sepolia.id })
  const demo = data?.mode === 'demo'
  const wallet = useBalance({
    address: address ?? '0x0000000000000000000000000000000000000000',
    chainId: sepolia.id,
    query: { enabled: !!address && !demo, refetchInterval: 15000 },
  })

  useEffect(() => {
    let offset = 0
    const socket = io(api, {
      transports: ['websocket'],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30000,
    })
    socket.on('connect', () => socket.emit('subscribe:market', { symbol: '*' }))
    socket.on('disconnect', () => setOnline(false))
    socket.on('snapshot', (snapshot: Snapshot) => {
      offset = snapshot.now - Date.now()
      setNow(snapshot.now)
      setMarkets((prev) => ({ ...prev, [snapshot.symbol]: snapshot }))
      setOnline(true)
    })
    function patch(pair: Pair, update: (v: Snapshot) => Snapshot) {
      setMarkets((prev) => {
        const state = prev[pair]
        return state ? { ...prev, [pair]: update(state) } : prev
      })
    }
    socket.on('price:tick', (tick: Tick & { symbol: Pair }) =>
      patch(tick.symbol, (prev) => {
        const ticks = prev.ticks.slice(-1199)
        if (Math.floor((ticks.at(-1)?.timestamp ?? 0) / 1000) === Math.floor(tick.timestamp / 1000))
          ticks.pop()
        return { ...prev, ticks: [...ticks, tick] }
      }),
    )
    socket.on('pool:ratio', (e: { symbol: Pair; roundId: number; upTotal: string; downTotal: string }) =>
      patch(e.symbol, (prev) =>
        prev.active?.id === e.roundId
          ? { ...prev, active: { ...prev.active, up: e.upTotal, down: e.downTotal } }
          : prev,
      ),
    )
    const timer = setInterval(() => setNow(Date.now() + offset), 500)
    return () => {
      socket.disconnect()
      clearInterval(timer)
    }
  }, [])

  const startDemo = useCallback(async () => {
    const session = await request<Login>('auth/demo', '', {})
    sessionStorage.setItem('predictx', session.token)
    setToken(session.token)
  }, [])
  useEffect(() => {
    if (!demo) return
    const saved = sessionStorage.getItem('predictx')
    if (saved) setToken(saved)
    else startDemo().catch(() => setError('Не удалось открыть демосчёт'))
  }, [demo, startDemo])

  useEffect(() => {
    if (!demo) {
      setToken('')
      setBook({ positions: [] })
    }
  }, [address, chainId, demo])

  // The first settled round may belong to any of the subscribed markets.
  const phase = symbols
    .map((pair) => {
      const market = markets[pair]
      return [market?.history[0]?.id, market?.active?.id].join(':')
    })
    .join('|')
  useEffect(() => {
    if (!token || !online || busy) return
    let current = true
    async function refresh() {
      try {
        const result = await request<Portfolio>('user/positions', token)
        if (current) setBook(result)
      } catch (e) {
        if (current && e instanceof RequestError) {
          setToken('')
          setBook({ positions: [] })
          if (demo) await startDemo().catch(() => setError('Не удалось открыть демосчёт'))
        }
      }
    }
    refresh()
    const timer = setInterval(refresh, 10000)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [token, online, phase, demo, startDemo, busy])

  async function perform(action: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (e) {
      setError(
        e instanceof RequestError
          ? e.message
          : 'Операция отменена или недоступна. Проверьте кошелёк и сеть.',
      )
    } finally {
      setBusy(false)
    }
  }

  function login() {
    return perform(async () => {
      if (demo) return startDemo()
      const account = address ?? (await connectAsync({ connector: connectors[0] })).accounts[0]
      if (chainId !== sepolia.id) await switchChainAsync({ chainId: sepolia.id })
      const { message, nonce } = await request<{ message: string; nonce: string }>('auth/nonce', '', {
        address: account,
      })
      const signature = await signMessageAsync({ account, message })
      const result = await request<Login>('auth/verify', '', { address: account, nonce, signature })
      setToken(result.token)
    })
  }

  function send(symbol: Pair, id: number, order?: { side: Side; amount: string }) {
    return perform(async () => {
      if (demo) {
        setBook(
          await request<Portfolio>(order ? 'demo/commit' : 'demo/claim', token, {
            symbol,
            id,
            ...order,
          }),
        )
        return
      }
      if (!client || !address || !data?.contract || chainId !== sepolia.id)
        throw new RequestError('Подключите Sepolia')
      const config = { address: data.contract, abi, chainId: sepolia.id, account: address }
      const hash = order
        ? await writeContractAsync({
            ...config,
            functionName: 'commitPosition',
            args: [BigInt(id), order.side === 'UP'],
            value: parseEther(order.amount),
          })
        : await writeContractAsync({ ...config, functionName: 'claimWinnings', args: [BigInt(id)] })
      const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 2 })
      if (receipt.status !== 'success') throw new RequestError('Контракт отклонил транзакцию')
      await wallet.refetch()
    })
  }
  const balance = demo ? book.balance : wallet.data && formatEther(wallet.data.value)
  return {
    data,
    markets,
    list: symbols.flatMap((pair) => markets[pair] ?? []),
    online,
    now,
    demo,
    connected: !!token,
    positions: book.positions,
    balance,
    busy,
    error,
    setError,
    login,
    send,
    address,
    logout: () => {
      setBook({ positions: [] })
      setToken('')
      disconnect()
    },
  }
}
