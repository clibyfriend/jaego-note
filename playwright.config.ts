import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  timeout: 15000,
  use: {
    channel: process.env.TEST_BROWSER || 'chrome',
    baseURL: 'http://127.0.0.1:4181',
    timezoneId: 'Asia/Seoul',
    // 처음 열 때 뜨는 사용법은 tests/guide.spec.ts에서만 확인한다.
    storageState: {
      cookies: [],
      origins: [
        { origin: 'http://127.0.0.1:4181', localStorage: [{ name: 'fridge-note.guide', value: 'seen' }] },
      ],
    },
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4181 --strictPort',
    url: 'http://127.0.0.1:4181',
  },
})
