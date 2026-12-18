import { fileURLToPath } from 'node:url'
export default {
  outputFileTracingRoot: fileURLToPath(new URL('../', import.meta.url)),
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  webpack(config) {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      'pino-pretty': false,
      lokijs: false,
      encoding: false,
    }
    return config
  },
}
