import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  timeout: 15000,
  use: {
    channel: process.env.TEST_BROWSER || 'chrome',
    baseURL: 'http://127.0.0.1:4181',
    timezoneId: 'Asia/Seoul',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4181 --strictPort',
    url: 'http://127.0.0.1:4181',
  },
})
