import { expect, test, type Page } from '@playwright/test'
import { friendlyAmount, readBackup, type Item } from '../src/inventory'
import { parseVoice, resolveVoice } from '../src/voice'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const click = (page: Page, name: string) => button(page, name).click()
const seed = (page: Page, items: object[]) =>
  page.addInitScript((items) => {
    if (localStorage.getItem('fridge-note.v1')) return
    localStorage.setItem('fridge-note.v1', JSON.stringify({ title: '목록', warning: 3, items, history: [] }))
  }, items)
const saved = (page: Page): Promise<Item[]> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('fridge-note.v1')!).items)
const milk = { id: 'milk', name: '우유', space: '냉장', amount: 1200, unit: 'ml', packSize: 1000 } as Item

test('통 단위로 풀어 쓴 양', () => {
  const cases: [number, Item['unit'], number | undefined, string | undefined][] = [
    [1200, 'ml', 1000, '1통 + 200ml'],
    [900, 'ml', 1000, '900ml / 1,000ml'],
    [2000, 'ml', 1000, '2통'],
    [0.3, 'L', 0.1, '3통'],
    [2.7, 'L', 0.9, '3통'],
    [1200, 'ml', undefined, undefined],
    [1.5, '통', undefined, '1통 반'],
    [0.5, '통', undefined, '반 통'],
    [1.2, '통', undefined, undefined],
    [2, '통', 1000, undefined],
    [0.5, 'kg', undefined, undefined],
  ]
  for (const [amount, unit, packSize, expected] of cases)
    expect.soft(friendlyAmount({ amount, unit, packSize }), amount + unit).toBe(expected)
})

test('한 통 용량의 백업 검증', () => {
  const backup = (packSize?: unknown) =>
    JSON.stringify({ title: '목록', warning: 3, items: [{ ...milk, packSize }], history: [] })
  expect(readBackup(backup(1000)).items[0].packSize).toBe(1000)
  expect(readBackup(backup()).items[0].packSize).toBeUndefined()
  for (const wrong of [0, -1, '1000', null, 1e8]) expect(() => readBackup(backup(wrong))).toThrow()
})

test('음성으로 말한 통을 한 통 용량으로 계산', () => {
  const run = (text: string) => {
    const command = parseVoice(text, [milk], '2026-12-27')
    const change = command.type === 'edit' ? resolveVoice(command.action, command.candidates[0]) : command
    return change.type === 'update' ? [change.item.amount, change.item.unit, change.item.packSize] : change.type
  }
  expect(run('우유 한 통 마셨어')).toEqual([200, 'ml', 1000])
  expect(run('우유 한 통 반 남았어')).toEqual([1500, 'ml', 1000])
  expect(run('우유 300ml 마셨어')).toEqual([900, 'ml', 1000])
  expect(run('우유 두 통 마셨어')).toBe('finish')
  expect(run('우유 50퍼센트 남았어')).toEqual([50, '%', undefined])
})

test('한 통 용량 등록, 한 통 더하기, 같은 물품 하나 더', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await seed(page, [])
  await page.goto('/')
  await click(page, '한 줄로') // 큰 카드로 보기
  await click(page, '물품 추가')
  await page.getByLabel('물품 이름').fill('우유')
  await click(page, '+3일')
  await expect(page.getByLabel('한 통 용량')).toHaveCount(0)
  await page.getByLabel('단위').selectOption('ml')
  await page.getByLabel('남은 양', { exact: true }).fill('200')
  await page.getByLabel('한 통 용량').fill('1000')
  await click(page, '추가하기')
  const cards = page.getByRole('article', { name: '우유' })
  await expect(cards).toContainText('200ml / 1,000ml')
  await click(page, '우유 한 통 더하기')
  await expect(cards).toContainText('1통 + 200ml')
  await expect(cards).toContainText('총 1,200ml')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

  await click(page, '우유 더보기')
  await click(page, '같은 물품 하나 더')
  await expect(page.getByLabel('물품 이름')).toHaveValue('우유')
  await expect(page.getByLabel('남은 양', { exact: true })).toHaveValue('1000')
  await expect(page.locator('input[aria-label="소비기한"]')).toHaveValue('')
  await click(page, '+7일')
  await click(page, '추가하기')
  await expect(cards).toHaveCount(2)
  const items = await saved(page)
  expect(new Set(items.map((i) => i.id)).size).toBe(2)
  expect(new Set(items.map((i) => i.expiry)).size).toBe(2)

  await cards.first().getByRole('button', { name: '우유 수정' }).click()
  await page.getByLabel('한 통 용량').fill('')
  await click(page, '저장하기')
  await expect(cards.first()).toContainText('1,200 ml')
  expect((await saved(page)).filter((i) => i.packSize)).toHaveLength(1)
})

test('반 통씩 줄이고 마지막 반 통은 소비 완료 확인', async ({ page }) => {
  await seed(page, [{ id: 's', name: '쌈장', space: '냉장', amount: 1.5, unit: '통' }])
  await page.goto('/')
  const card = page.getByRole('article', { name: '쌈장' })
  await expect(card).toContainText('1통 반')
  await click(page, '쌈장 반 통 줄이기')
  await expect(card).toContainText('1 통')
  await click(page, '쌈장 반 통 줄이기')
  await expect(card).toContainText('반 통')
  await click(page, '쌈장 반 통 줄이기')
  await expect(page.getByRole('dialog', { name: '소비 완료' })).toBeVisible()
})
