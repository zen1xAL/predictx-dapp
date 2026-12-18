'use client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createConfig, http, injected, WagmiProvider } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { useState } from 'react'

const config = createConfig({
  chains: [sepolia],
  connectors: [injected()],
  transports: {
    [sepolia.id]: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined),
  },
  ssr: true,
})

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient())
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </WagmiProvider>
  )
}
