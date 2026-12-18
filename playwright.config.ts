import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  outputDir: '.tmp/results',
  timeout: 90000,
  use: {
    baseURL: 'http://localhost:3000',
    channel: process.platform === 'win32' ? 'msedge' : 'chromium',
    viewport: { width: 1440, height: 1000 },
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 120000,
  },
})
