import { expect, test, type Page } from '@playwright/test'

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const seed = (page: Page, items: object[]) =>
  page.addInitScript((list) => {
    if (localStorage.getItem('fridge-note.v1')) return
    const local = (offset: number) => {
      const now = new Date()
      return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset))
        .toISOString()
        .slice(0, 10)
    }
    const items = list.map(({ days, ...item }: { days?: number }, i) => ({
      ...{ id: 'i' + i, space: '냉장', amount: 1, unit: '개' },
      ...item,
      ...(days === undefined ? {} : { expiry: local(days) }),
    }))
    localStorage.setItem('fridge-note.v1', JSON.stringify({ title: '목록', warning: 3, items, history: [] }))
  }, items)
const shown = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    return ((await registration?.getNotifications()) ?? []).map((n) => [n.title, n.body])
  })
const dismiss = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    for (const n of await registration.getNotifications()) n.close()
  })
/** 앱이 닫혀 있을 때 Chrome이 보내는 주기적 확인을 흉내 낸다. */
async function backgroundCheck(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const found = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId)
    }),
  )
  await cdp.send('ServiceWorker.enable')
  const origin = new URL(page.url()).origin
  await cdp.send('ServiceWorker.dispatchPeriodicSyncEvent', {
    origin,
    registrationId: await found,
    tag: 'expiry',
  })
}

test('소비기한이 임박한 물품을 하루 한 번 알림', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  await seed(page, [
    { name: '우유', days: 0 },
    { name: '달걀', days: 2 },
    { name: '두부', days: 3 },
    { name: '딸기', days: 1 },
    { name: '치즈', days: 10 },
    { name: '버터', days: -1 },
    { name: '소금' },
    { name: '예시', days: 0, sample: true },
  ])
  await page.goto('/')
  expect(await shown(page)).toEqual([])
  await click(page, '설정')
  await click(page, '알림 켜기')
  await expect(page.getByRole('button', { name: '알림 켜짐' })).toHaveAttribute('aria-pressed', 'true')
  const expected = [['소비기한이 얼마 남지 않은 물품 4개', '우유 오늘까지, 딸기 D-1, 달걀 D-2 외 1개']]
  await expect.poll(() => shown(page)).toEqual(expected)

  await dismiss(page)
  await page.reload()
  await expect(page.getByRole('article')).toHaveCount(8)
  await backgroundCheck(page)
  await page.waitForTimeout(500)
  expect(await shown(page)).toEqual([])

  await page.evaluate(async () => {
    const cache = await caches.open('fridge-alerts')
    await cache.put('/expiry-alerts-day', new Response('2000-01-01'))
  })
  await backgroundCheck(page)
  await expect.poll(() => shown(page)).toEqual(expected)

  await click(page, '설정')
  await click(page, '알림 켜짐')
  await expect(page.getByRole('button', { name: '알림 켜기' })).toBeVisible()
  expect(await page.evaluate(() => caches.has('fridge-alerts'))).toBe(false)
})

test('임박한 물품이 없거나 알림을 켜지 않으면 알리지 않기', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  await seed(page, [{ name: '치즈', days: 10 }])
  await page.goto('/')
  await click(page, '설정')
  await click(page, '알림 켜기')
  await expect(page.getByRole('button', { name: '알림 켜짐' })).toBeVisible()
  await page.waitForTimeout(500)
  expect(await shown(page)).toEqual([])
  await click(page, '닫기')
  await click(page, '물품 추가')
  await page.getByLabel('물품 이름').fill('우유')
  await click(page, '오늘')
  await click(page, '추가하기')
  await expect.poll(() => shown(page)).toEqual([['소비기한이 얼마 남지 않은 물품 1개', '우유 오늘까지']])
})

test('알림을 차단했을 때 안내', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'denied' })
    Notification.requestPermission = async () => 'denied'
  })
  await page.goto('/')
  await click(page, '설정')
  await click(page, '알림 켜기')
  await expect(page.getByRole('alert')).toContainText('알림이 차단돼 있어요')
  await expect(page.getByRole('button', { name: '알림 켜기' })).toBeVisible()
})
