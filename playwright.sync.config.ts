import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'sync-tests',
  timeout: 45000,
  expect: { timeout: 10000 },
  use: {
    channel: process.env.TEST_BROWSER || 'chrome',
    baseURL: 'http://127.0.0.1:4183',
    timezoneId: 'Asia/Seoul',
    // 처음 열 때 뜨는 사용법은 tests/guide.spec.ts에서만 확인한다.
    storageState: {
      cookies: [],
      origins: [
        { origin: 'http://127.0.0.1:4183', localStorage: [{ name: 'fridge-note.guide', value: 'seen' }] },
      ],
    },
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4183 --strictPort',
    env: { VITE_USE_EMULATORS: 'true' },
    url: 'http://127.0.0.1:4183',
    reuseExistingServer: !!process.env.REUSE_SYNC_TEST_SERVER,
  },
})
