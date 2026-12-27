import { expect, test, type Page } from '@playwright/test'
import { card, click, saved, seed, undoToast } from './helpers'

const milk = { id: 'm', name: '우유', space: '냉장', amount: 700, unit: 'ml', packSize: 1000, expiry: '2099-01-05', tags: ['유제품', '간식'] }
const ham = { id: 'h', name: '햄', space: '냉장', amount: 2, unit: '팩' }
const kimchi = { id: 'k', name: '김치', space: '냉장', amount: 1, unit: '통' }
const dialog = (page: Page) => page.getByRole('dialog')
async function fill(page: Page, name: string, amount: string, unit: string, date?: string) {
  await click(page, '물품 추가')
  await page.getByLabel('물품 이름').fill(name)
  await page.getByLabel('단위').selectOption(unit)
  await page.getByLabel('남은 양', { exact: true }).fill(amount)
  if (date) await page.locator('dialog input[type=date]').fill(date)
  else await click(page, '사용 안 함')
  await click(page, '추가하기')
}

test('같은 이름은 합치거나 새로 등록하거나 취소한다', async ({ page }) => {
  await seed(page, [milk, ham, kimchi])
  await page.goto('/')
  // 취소하면 아무것도 바뀌지 않는다.
  await fill(page, ' 우 유 ', '1', 'L', '2099-01-05')
  await expect(dialog(page)).toContainText('이미 등록된 물품')
  await expect(dialog(page)).toContainText('700ml')
  await click(page, '취소')
  expect((await saved(page)).items).toEqual([milk, ham, kimchi])

  // L를 ml로 바꿔 더하고 ID, 태그, 용량, 날짜는 그대로 둔다.
  await fill(page, '우유', '1', 'L', '2099-01-05')
  await click(page, '기존 물품에 수량 추가')
  await expect(card(page, '우유')).toHaveCount(1)
  expect((await saved(page)).items.find((i) => i.id === 'm')).toEqual({ ...milk, amount: 1700 })
  await undoToast(page)
  await expect.poll(async () => (await saved(page)).items).toEqual([milk, ham, kimchi])

  // 비슷하지만 다른 이름은 안내하지 않는다.
  await fill(page, '김', '1', '봉')
  await expect(dialog(page)).toHaveCount(0)
  await expect(card(page, '김')).toHaveCount(1)
})

test('날짜와 단위가 다르면 새 물품을 권하고 날짜를 고르게 한다', async ({ page }) => {
  await seed(page, [milk, ham])
  await page.goto('/')
  await fill(page, '우유', '2', '통', '2099-02-01')
  await expect(dialog(page)).toContainText('새 물품으로 등록하는 걸 권장해요')
  await expect(dialog(page).getByRole('button', { name: /2099.01.05 유지/ })).toHaveAttribute('aria-pressed', 'true')
  await dialog(page).getByRole('button', { name: /2099.02.01로 변경/ }).click()
  await click(page, '기존 물품에 수량 추가')
  // 한 통 1,000ml를 알고 있으므로 통도 바꿔 더한다.
  expect((await saved(page)).items.find((i) => i.id === 'm')).toEqual({ ...milk, amount: 2700, expiry: '2099-02-01' })

  await fill(page, '햄', '300', 'g')
  await expect(dialog(page)).toContainText('단위가 달라 합칠 수 없어요')
  await expect(dialog(page).getByRole('button', { name: '기존 물품에 수량 추가' })).toBeDisabled()
  await click(page, '새 물품으로 등록')
  await expect(card(page, '햄')).toHaveCount(2)
  expect((await saved(page)).items.filter((i) => i.name === '햄').map((i) => [i.amount, i.unit])).toEqual([
    [300, 'g'],
    [2, '팩'],
  ])
})
