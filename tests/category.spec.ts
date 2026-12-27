import { expect, test, type Page } from '@playwright/test'

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const item = (name: string, space: string, more = {}) => ({
  ...{ id: name, name, space, amount: 1, unit: '개' },
  ...more,
})

test('냉장고, 팬트리, 생활용품으로 나누어 보기와 등록', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.addInitScript(
    (items) => {
      if (localStorage.getItem('fridge-note.v1')) return
      localStorage.setItem('fridge-note.v1', JSON.stringify({ title: '목록', warning: 3, items, history: [] }))
    },
    [item('우유', '냉장'), item('만두', '냉동'), item('참치캔', '실온'), item('사과향 세제', '생활용품')],
  )
  await page.goto('/')
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(4)
  await click(page, '냉장고')
  await expect(cards).toHaveCount(2)
  await click(page, '냉동')
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('만두')
  await click(page, '냉동')
  await expect(cards).toHaveCount(2)
  await click(page, '팬트리')
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('참치캔')
  await click(page, '생활용품')
  await expect(cards).toHaveCount(1)
  await expect(cards).not.toContainText('#과일')

  await click(page, '물품 추가')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: '생활용품' })).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('button', { name: '사용 안 함' })).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('button', { name: '육류' })).toHaveCount(0)
  await page.getByLabel('물품 이름').fill('키친타올')
  await click(page, '추가하기')
  await expect(cards).toHaveCount(5)
  await click(page, '생활용품')
  await expect(cards).toHaveCount(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

  await click(page, 'AI 메뉴 추천')
  const choices = page.locator('.ingredient-grid button')
  await expect(choices).toHaveCount(3)
  await expect(choices.filter({ hasText: '키친타올' })).toHaveCount(0)
})
