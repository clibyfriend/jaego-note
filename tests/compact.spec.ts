import { expect, test } from '@playwright/test'
import { card, click, expectNoOverflow, saved, seed } from './helpers'

const items = [
  { id: 'milk', name: '우유', space: '냉장', amount: 2, unit: '개', expiry: '2020-01-01', tags: ['유제품'] },
  { id: 'long', name: '이름이 아주 길어서 한 줄에 다 들어가지 않는 냉동 해물 모둠', space: '냉동', amount: 1500, unit: 'ml', packSize: 1000 },
  { id: 'half', name: '두부', space: '냉장', amount: 1.5, unit: '모' },
  { id: 'salt', name: '소금', space: '실온', amount: 1, unit: '개', uncounted: true },
]
const minimums = [{ id: '우유', name: '우유', amount: 3, unit: '개' }]

for (const width of [320, 390])
  test(`한 줄로 보기 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await seed(page, items, { minimums })
    await page.goto('/')
    const milk = card(page, '우유')
    await expect(milk).toBeVisible()
    await expect(milk.locator('.badge')).toBeHidden()
    await expect(milk.locator('.meta')).toBeHidden()
    for (const { name } of items) {
      const row = (await card(page, name).boundingBox())!
      const amount = (await card(page, name).locator('.amount').boundingBox())!
      expect(row.height).toBeLessThanOrEqual(52)
      expect(Math.abs(row.y + row.height / 2 - amount.y - amount.height / 2)).toBeLessThanOrEqual(1)
    }
    await expectNoOverflow(page)

    const x = async (name: string) => (await milk.getByRole('button', { name }).boundingBox())!.x
    expect(await x('우유 줄이기')).toBeLessThan(await x('우유 남은 양 수정'))
    expect(await x('우유 남은 양 수정')).toBeLessThan(await x('우유 늘리기'))
    await page.screenshot({ path: `test-results/compact-${width}.png`, fullPage: true })

    await click(page, '우유 늘리기')
    expect((await saved(page)).items.find((i) => i.id === 'milk')!.amount).toBe(3)
    await click(page, '우유 수정')
    await expect(page.getByRole('dialog')).toBeVisible()

    await page.reload()
    await expect(milk.locator('.badge')).toBeHidden()
    await click(page, '한 줄로')
    await expect(milk.locator('.badge')).toBeVisible()
    await page.reload()
    await expect(milk.locator('.badge')).toBeVisible()
    await click(page, '한 줄로')
    await page.reload()
    await expect(milk).toBeVisible()
    await expect(milk.locator('.badge')).toBeHidden()
  })

test('넓은 화면에서는 한 줄로 보기를 쓰지 않기', async ({ page }) => {
  await seed(page, items)
  await page.goto('/')
  await expect(card(page, '우유').locator('.badge')).toBeVisible()
  await expect(page.getByRole('button', { name: '한 줄로' })).toBeHidden()
})
