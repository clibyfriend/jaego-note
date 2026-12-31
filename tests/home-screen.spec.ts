import { devices, expect, test, type Page } from '@playwright/test'
import { click, seed, expectNoOverflow } from './helpers'

const phone = ({ userAgent, viewport }: (typeof devices)[string]) => ({ userAgent, viewport })
const android = phone(devices['Galaxy S9+'])
const iphone = phone(devices['iPhone 13'])
const addButton = (page: Page) => page.getByRole('button', { name: '홈 화면에 추가' })
const guide = (page: Page) => page.locator('.home-guide')
const offerInstall = (page: Page, outcome: string) =>
  page.evaluate((outcome) => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    window.dispatchEvent(Object.assign(event, { prompt: async () => ({ outcome }) }))
  }, outcome)

test('PC에서는 홈 화면 버튼을 보이지 않기', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(addButton(page)).toHaveCount(0)
  await click(page, '설정')
  await expect(addButton(page)).toHaveCount(0)
})

test.describe('안드로이드', () => {
  test.use(android)
  test('설치 창에서 추가하면 버튼 숨기기', async ({ page }) => {
    await page.goto('/')
    await expect(addButton(page)).toBeVisible()
    await offerInstall(page, 'dismissed')
    await addButton(page).click()
    await expect(addButton(page)).toBeVisible()
    await expect(guide(page)).toHaveCount(0)
    await offerInstall(page, 'accepted')
    await addButton(page).click()
    await expect(addButton(page)).toHaveCount(0)
  })
  test('설치 창이 없으면 방법을 안내하고, 닫아도 설정에 남기기', async ({ page }) => {
    await seed(page, [])
    await page.goto('/')
    await addButton(page).click()
    await expect(guide(page)).toContainText('브라우저의 메뉴')
    await expectNoOverflow(page)
    await click(page, '홈 화면 안내 닫기')
    await expect(addButton(page)).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(addButton(page)).toHaveCount(0)
    await click(page, '설정')
    await expect(addButton(page)).toBeVisible()
  })
  test('홈 화면에서 연 앱에는 보이지 않기', async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window)
      window.matchMedia = (query) =>
        original(query.includes('display-mode: standalone') ? 'all' : query)
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(addButton(page)).toHaveCount(0)
  })
})

test.describe('아이폰', () => {
  test.use(iphone)
  test('공유 버튼으로 추가하는 방법 안내', async ({ page }) => {
    await seed(page, [])
    await page.goto('/')
    await addButton(page).click()
    await expect(guide(page)).toContainText('공유 버튼')
    await expect(guide(page)).toContainText('다시 로그인')
    await expectNoOverflow(page)
    await page.screenshot({ path: 'test-results/home-iphone.png' })
  })
})

test.describe('카카오톡', () => {
  test.use({ ...android, userAgent: android.userAgent + ' KAKAOTALK 11.0.0' })
  test('다른 브라우저로 열도록 안내', async ({ page }) => {
    await page.goto('/')
    await addButton(page).click()
    await expect(guide(page)).toContainText('다른 브라우저로 열기')
  })
})

test('iPhone 홈 화면 아이콘을 180px PNG로 제공하기', async ({ page }) => {
  await page.goto('/')
  const href = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  const response = await page.request.get(new URL(href!, page.url()).href)
  expect(response.headers()['content-type']).toBe('image/png')
  const png = await response.body()
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180])
})
