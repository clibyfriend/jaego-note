import { expect, test, type Page } from '@playwright/test'
import { readBackup, type Inventory, type Item } from '../src/inventory'
import { finishItem, lastItem, register } from '../src/stock'
import { operation, revert } from '../src/undo'
import { logStep, logUsage, recentMonths, summarize } from '../src/usage'

const date = '2026-12-27'
const milk = { id: 'm', name: '우유', space: '냉장', amount: 1000, unit: 'ml', packSize: 1000 } as Item
const roll = { id: 'r', name: '휴지', space: '생활용품', amount: 5, unit: '개' } as Item
const empty: Inventory = { title: '목록', warning: 3, items: [] }
const counts = (data: Inventory) => data.usage?.map((u) => [u.used, u.wasted, u.bought])

test('± 조절을 하루 단위로 집계하고 잘못 누른 것은 되돌리기', () => {
  let data = logStep(empty, milk, -50, date)
  data = logStep(data, milk, -50, date)
  expect(counts(data)).toEqual([[100, 0, 0]])
  data = logStep(data, milk, 50, date)
  expect(counts(data)).toEqual([[50, 0, 0]])
  data = logStep(data, milk, 500, date)
  expect(counts(data)).toEqual([[0, 0, 0]])
  expect(summarize(data.usage!, '2026-12')).toEqual([])
  expect(logStep(empty, milk, 50, date)).toBe(empty)

  let rolls = logStep(empty, roll, -1, date)
  rolls = logStep(rolls, roll, 3, date)
  expect(counts(rolls)).toEqual([[0, 0, 2]])
})

test('이름과 단위별 월 요약', () => {
  let data = logUsage(empty, milk, { used: 0.1 }, '2026-12-01')
  data = logUsage(data, milk, { used: 0.2, bought: 5 }, '2026-12-02')
  data = logUsage(data, { ...milk, id: 'm2' }, { wasted: 200 }, '2026-12-03')
  data = logUsage(data, milk, { used: 999 }, '2026-11-30')
  expect(summarize(data.usage!, '2026-12')).toEqual([
    { name: '우유', unit: 'ml', used: 0.3, wasted: 200, bought: 5 },
  ])
  const renamed = logUsage(data, { ...milk, name: '저지방 우유' }, { used: 1 }, '2026-12-04')
  expect(summarize(renamed.usage!, '2026-12').map((r) => r.name)).toEqual(['우유', '저지방 우유'])
  expect(recentMonths('2026-01-31')).toEqual(['2026-01', '2025-12', '2025-11'])
})

test('수량 없는 물품은 기록만 남기고 집계하지 않기', () => {
  const salt = { id: 's', name: '소금', space: '실온', amount: 1, unit: '개', uncounted: true } as Item
  const added = register(empty, [{ item: salt }])
  expect(added.usage).toBeUndefined()
  const finished = finishItem(added, salt, '소비 완료', date)
  expect(finished.usage).toBeUndefined()
  expect(finished.history).toEqual([{ ...salt, event: '소비 완료', date }])
  expect(lastItem(finished, '소금')?.uncounted).toBe(true)
})

test('소비 완료를 되돌릴 때 다른 기기에서 더한 집계는 남기기', () => {
  const before = { ...empty, items: [milk] }
  const after = finishItem(before, milk, '소비 완료', date)
  const op = operation(before, after, '소비')
  const result = revert(logUsage(after, milk, { used: 30 }, date), op)
  if ('conflict' in result) throw new Error(result.conflict)
  expect(result.data.items).toEqual([milk])
  expect(result.data.history).toEqual([])
  expect(counts(result.data)).toEqual([[30, 0, 0]])
})

test('집계의 백업 검증과 예전 백업 호환', () => {
  const data = logUsage(empty, milk, { used: 100 }, date)
  expect(readBackup(JSON.stringify(data)).usage).toEqual(data.usage)
  expect(readBackup(JSON.stringify(empty)).usage).toBeUndefined()
  for (const wrong of [{ used: '1' }, { date: '2026-13-01' }, { unit: '줄' }, { name: '' }])
    expect(() => readBackup(JSON.stringify({ ...data, usage: [{ ...data.usage![0], ...wrong }] }))).toThrow()
  expect(() => readBackup(JSON.stringify({ ...data, usage: [data.usage![0], data.usage![0]] }))).toThrow()
})

test('줄이기, 한 통 더하기, 소비 완료, 폐기와 복원을 소비 기록에 집계', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.addInitScript(
    (items) => {
      if (localStorage.getItem('fridge-note.v1')) return
      localStorage.setItem('fridge-note.v1', JSON.stringify({ title: '목록', warning: 3, items, history: [] }))
    },
    [milk, roll],
  )
  const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click(page, '한 줄로') // 큰 카드로 보기
  await click(page, '우유 줄이기')
  await click(page, '우유 줄이기')
  await click(page, '우유 한 통 더하기')
  await click(page, '휴지 줄이기')
  const row = (name: string) =>
    page.getByRole('region', { name: '월별 요약' }).getByRole('listitem').filter({ hasText: name })
  await click(page, '소비 기록')
  await expect(row('우유')).toContainText('소비 100ml')
  await expect(row('우유')).toContainText('구매 1,000ml')
  await expect(row('휴지')).toHaveText(/휴지\s*소비 1개$/)

  await click(page, '우리집 재고')
  await click(page, '우유 수정')
  await page.getByLabel('남은 양', { exact: true }).fill('300')
  await click(page, '저장하기')
  await click(page, '우유 더보기')
  await click(page, '폐기')
  await click(page, '폐기')
  await click(page, '휴지 더보기')
  await click(page, '소비 완료')
  await click(page, '소비 완료')
  await click(page, '소비 기록')
  await expect(row('우유')).toContainText('소비 100ml')
  await expect(row('우유')).toContainText('폐기 300ml')
  await expect(row('휴지')).toContainText('소비 5개')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

  await page.getByRole('article').filter({ hasText: '우유' }).getByText('복원').click()
  await expect(row('우유')).not.toContainText('폐기')
  await page.getByRole('article').getByRole('button', { name: '휴지 기록 삭제' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '기록 삭제', exact: true }).click()
  await expect(row('휴지')).toHaveCount(0)
  await expect(row('우유')).toContainText('소비 100ml')

  // 물품이 남아 있어도 날짜별 집계만 따로 지울 수 있다.
  await page.getByRole('button', { name: /^우유 .* 집계 삭제$/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: '집계 삭제', exact: true }).click()
  await expect(page.getByRole('region', { name: '월별 요약' })).toContainText('집계된 내용이 없어요')
  await page.reload()
  await expect(page.getByRole('region', { name: '월별 요약' })).toContainText('집계된 내용이 없어요')
  await click(page, '우리집 재고')
  await expect(page.getByRole('article', { name: '우유' })).toContainText('300ml')
})
