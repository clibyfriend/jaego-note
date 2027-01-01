import { expect, test } from '@playwright/test'
import { readBackup, type Inventory, type Item } from '../src/inventory'
import { register, removeItem } from '../src/stock'
import { combine, operation, revert } from '../src/undo'
import { card, click, expectNoOverflow, saved, seed, toast, undoLast } from './helpers'

const egg = {
  ...{ id: 'egg', name: '달걀', space: '냉장', amount: 10, unit: '개' },
  ...{ expiry: '2099-01-05', tags: ['아침', '달걀·두부'] },
} as Item
const milk = { id: 'milk', name: '우유', space: '냉장', amount: 1200, unit: 'ml', packSize: 1000 } as Item
const empty: Inventory = { title: '목록', warning: 3, items: [egg, milk] }
const data = (result: ReturnType<typeof revert>) => {
  if ('conflict' in result) throw new Error('conflict ' + result.conflict)
  return result.data
}

test('되돌릴 때 다른 기기의 변경을 보존하기', () => {
  const after = removeItem(empty, egg)
  const op = operation(empty, after, '소비')
  // 그사이 가족이 우유를 마셨다.
  const other = { ...after, items: after.items.map((i) => ({ ...i, amount: 900 })) }
  const restored = data(revert(other, op))
  expect(restored.items.map((i) => [i.name, i.amount])).toEqual([
    ['달걀', 10],
    ['우유', 900],
  ])
  expect(restored.items[0]).toEqual(egg)

  const less = { ...empty, items: [{ ...egg, amount: 9 }, milk] }
  const used = operation(empty, less, '사용')
  expect(revert({ ...less, items: [{ ...egg, amount: 8 }, milk] }, used)).toEqual({ conflict: '달걀' })
  // 저장하면서 바뀌는 필드 순서와 옛 total은 다른 변경으로 보지 않는다.
  const { id, ...rest } = less.items[0]
  expect('data' in revert({ ...less, items: [{ ...rest, id, total: 5 } as Item, milk] }, used)).toBe(true)
})

test('일괄 등록은 하나라도 달라졌으면 모두 그대로 두기', () => {
  const drafts = ['가', '나'].map((id) => ({ item: { ...egg, id, name: id } }))
  const after = register(empty, drafts)
  const op = operation(empty, after, '등록')
  expect(data(revert(after, op)).items).toEqual(empty.items)
  const partly = { ...after, items: after.items.map((i) => (i.id === '나' ? { ...i, amount: 1 } : i)) }
  expect(revert(partly, op)).toEqual({ conflict: '나' })
})

test('이어 누른 수량만 한 작업으로 묶기', () => {
  const step = (from: Inventory, amount: number) => {
    const next = { ...from, items: from.items.map((i) => (i.id === 'egg' ? { ...i, amount } : i)) }
    return { next, op: operation(from, next, '', 'egg') }
  }
  const first = step(empty, 9)
  const second = step(first.next, 8)
  const merged = combine(first.op, second.op)!
  expect(merged.label).toBe('달걀 2개를 사용했어요.')
  expect(data(revert(second.next, merged)).items[0].amount).toBe(10)
  // 사이에 다른 기기가 바꿨으면 묶지 않아야 그 변경까지 되돌리지 않는다.
  const family = { ...first.next, items: first.next.items.map((i) => ({ ...i, amount: i.amount - 1 })) }
  expect(combine(first.op, step(family, 7).op)).toBeUndefined()
  expect(combine({ ...first.op, time: first.op.time - 60000 }, second.op)).toBeUndefined()
})

test('즐겨찾기 백업 검증', () => {
  const backup = (favorite: unknown) =>
    JSON.stringify({ ...empty, items: [{ ...egg, favorite }, { ...milk }] })
  expect(readBackup(backup(true)).items[0].favorite).toBe(true)
  expect(readBackup(backup(undefined)).items[0].favorite).toBeUndefined()
  expect(() => readBackup(backup('예'))).toThrow()
})

test('즐겨찾기를 앞에 모으고 필터로 보고 새로고침 뒤에도 유지', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const soap = { id: 's', name: '세제', space: '생활용품', amount: 1, unit: '통' }
  await seed(page, [{ ...egg, expiry: '2099-01-01' }, { ...milk, expiry: '2099-01-02' }, soap])
  await page.goto('/')
  await click(page, '한 줄로') // 큰 카드로 보기
  const names = () => page.getByRole('article').evaluateAll((all) => all.map((el) => el.ariaLabel))
  expect(await names()).toEqual(['달걀', '우유', '세제'])
  await click(page, '세제 즐겨찾기')
  await expect.poll(names).toEqual(['세제', '달걀', '우유'])
  await click(page, '우유 즐겨찾기')
  await expect.poll(names).toEqual(['우유', '세제', '달걀'])
  await expect(page.getByRole('button', { name: '우유 즐겨찾기' })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await click(page, '즐겨찾기')
  await expect.poll(names).toEqual(['우유', '세제'])
  await click(page, '생활용품')
  await expect.poll(names).toEqual(['세제'])
  await click(page, '전체')
  await click(page, '우유 수정')
  await click(page, '저장하기')
  await expect(page.getByRole('button', { name: '우유 즐겨찾기' })).toHaveAttribute('aria-pressed', 'true')
  await click(page, '우유 즐겨찾기')
  await expect.poll(names).toEqual(['세제'])
  await undoLast(page)
  await expect.poll(names).toEqual(['우유', '세제'])
  await expectNoOverflow(page)
})

test('여러 작업을 순서대로 되돌리기', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await seed(page, [egg, milk])
  await page.goto('/')
  await click(page, '한 줄로') // 큰 카드로 보기
  const undo = page.getByRole('button', { name: '최근 작업 되돌리기' })
  await expect(undo).toBeDisabled()
  const before = await saved(page)
  for (let i = 0; i < 4; i++) await click(page, '우유 줄이기')
  // 수량 버튼은 화면을 가리는 알림을 띄우지 않는다.
  await expect(undo).toHaveAttribute('title', '되돌리기 · 우유 200ml를 사용했어요.')
  await expect(toast(page)).toHaveCount(0)
  await click(page, '달걀 더보기')
  await click(page, '소비 완료')
  await click(page, '소비 완료')
  await expect(toast(page)).toContainText('달걀을 모두 사용했어요.')
  await expect(toast(page).getByRole('button')).toHaveCount(0)
  await expectNoOverflow(page)
  await click(page, '우유 더보기')
  await click(page, '물품 삭제')
  await click(page, '물품 삭제')
  await expect(page.getByRole('article')).toHaveCount(0)
  await undoLast(page)
  await expect(card(page, '우유')).toContainText('1통')
  await undo.click()
  await expect(card(page, '달걀')).toContainText('#아침')
  await undo.click()
  await expect(card(page, '우유')).toContainText('1통 + 200ml')
  await expect(undo).toBeDisabled()
  const after = await saved(page)
  expect(after.items).toEqual(before.items)
  expect(after.history).toEqual([])
  expect(after.usage?.every((row) => !row.used && !row.wasted && !row.bought)).toBe(true)
})

test('추가와 수정, 소비 완료를 되돌리고 최대 10개까지 기억', async ({ page }) => {
  await seed(page, [egg])
  await page.goto('/')
  await click(page, '물품 추가')
  await page.getByLabel('물품 이름').fill('두부')
  await click(page, '사용 안 함')
  await click(page, '추가하기')
  await expect(card(page, '두부')).toBeVisible()
  await undoLast(page)
  await expect(card(page, '두부')).toHaveCount(0)

  await click(page, '달걀 수정')
  await click(page, '구매일')
  await page.getByLabel('남은 양', { exact: true }).fill('3')
  await click(page, '저장하기')
  await expect(card(page, '달걀')).toContainText('3 개')
  await undoLast(page)
  await expect(card(page, '달걀')).toContainText('2099.01.05')
  await expect(card(page, '달걀')).toContainText('10 개')

  await click(page, '달걀 더보기')
  await click(page, '소비 완료')
  await click(page, '소비 완료')
  await expect(card(page, '달걀')).toHaveCount(0)
  await undoLast(page)
  await expect(card(page, '달걀')).toContainText('10 개')

  await click(page, '달걀 더보기')
  await click(page, '소비 완료')
  await click(page, '소비 완료')
  await click(page, '소비 기록')
  await click(page, '복원')
  await expect(page.getByRole('article')).toHaveCount(0)
  await undoLast(page)
  await expect(page.getByRole('article')).toContainText('달걀')
  await click(page, '달걀 기록 삭제')
  await click(page, '기록 삭제')
  await expect(page.getByRole('article')).toHaveCount(0)
  await undoLast(page)
  await expect(page.getByRole('region', { name: '월별 요약' })).toContainText('소비 10개')
  await undoLast(page)
  await click(page, '우리집 재고')
  await expect(card(page, '달걀')).toContainText('10 개')

  for (let i = 0; i < 12; i++) await click(page, '달걀 즐겨찾기')
  const undo = page.getByRole('button', { name: '최근 작업 되돌리기' })
  for (let i = 0; i < 10; i++) await undo.click()
  await expect(undo).toBeDisabled()
})
