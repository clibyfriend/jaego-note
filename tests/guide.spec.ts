import { expect, test, type Page } from '@playwright/test'
import { card, click, expectNoOverflow, saved, seed } from './helpers'

// 다른 테스트와 달리 사용법을 본 적 없는 브라우저로 연다.
test.use({ storageState: { cookies: [], origins: [] } })
const guide = (page: Page) => page.getByRole('dialog', { name: '사용법 안내' })

for (const width of [320, 390, 1280])
  test(`처음 열면 빈 목록과 사용법을 보여 주기 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/')
    await expect(guide(page)).toBeVisible()
    expect((await saved(page)).items).toEqual([])
    for (let step = 1; step <= 4; step++) {
      await expect(guide(page)).toContainText(`${step} / 4`)
      await expectNoOverflow(page)
      await page.screenshot({ path: `test-results/guide-${width}-${step}.png` })
      if (step < 4) await click(page, '다음')
    }
    await click(page, '이전')
    await expect(guide(page)).toContainText('3 / 4')
    await click(page, '다음')
    await click(page, '첫 물품 등록하기')
    await page.getByLabel('물품 이름').fill('두부')
    await click(page, '+7일')
    await click(page, '추가하기')
    await expect(card(page, '두부')).toBeVisible()
  })

test('닫은 사용법은 다시 저절로 열지 않고 빈 목록과 설정에서 보기', async ({ page }) => {
  await page.goto('/')
  await click(page, '건너뛰기')
  await page.reload()
  await expect(page.getByText('등록한 물품이 없어요')).toBeVisible()
  await expect(guide(page)).toHaveCount(0)
  await click(page, '사용법 보기')
  await expect(guide(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(guide(page)).toHaveCount(0)
  await click(page, '설정')
  await page.getByRole('dialog').getByRole('button', { name: '사용법 보기' }).click()
  await expect(guide(page)).toBeVisible()
})

test('쓰던 목록이 있으면 물품을 그대로 두고 사용법을 띄우지 않기', async ({ page }) => {
  const old = { id: 'example0', name: '우유', space: '냉장', amount: 400, unit: 'ml', sample: true }
  await seed(page, [old])
  await page.goto('/')
  await expect(card(page, '우유')).toBeVisible()
  await expect(guide(page)).toHaveCount(0)
  expect((await saved(page)).items).toEqual([old])
})
