import { expect, test } from '@playwright/test'
import { readBackup, type Item } from '../src/inventory'
import { shortages } from '../src/minimum'
import { mergeAmount } from '../src/stock'
import { parseVoice, resolveVoice } from '../src/voice'
import { parseList } from '../src/voiceList'
import { card, click, expectNoOverflow, saved, seed, undoToast } from './helpers'

const salt = { id: 'salt', name: '소금', space: '실온', amount: 1, unit: '개', uncounted: true } as Item
const today = '2026-12-28'

test('수량 없는 물품의 백업 검증, 합산과 재고 부족 제외', () => {
  const data = { title: '목록', warning: 3, items: [salt], minimums: [{ id: '소금', name: '소금', amount: 2, unit: '개' }] }
  const read = readBackup(JSON.stringify(data))
  expect(read.items[0].uncounted).toBe(true)
  expect(shortages(read, today)).toEqual([])
  expect(shortages({ ...read, items: [] }, today)).toHaveLength(1)
  expect(() => readBackup(JSON.stringify({ ...data, items: [{ ...salt, uncounted: 'yes' }] }))).toThrow()
  const { uncounted, ...counted } = salt
  expect(mergeAmount(counted as Item, salt)).toBeNull()
  expect(mergeAmount(salt, counted as Item)).toBeNull()
})

test('음성으로 수량 없는 물품 등록과 수정', () => {
  const change = (text: string) => {
    const command = parseVoice(text, [salt], today)
    if (command.type !== 'edit') throw new Error(command.type)
    return resolveVoice(command.action, command.candidates[0])
  }
  expect(change('소금 한 개 썼어').type).toBe('problem')
  expect(change('소금 다 썼어').type).toBe('finish')
  const counted = change('소금 두 봉 남았어')
  expect(counted).toMatchObject({ type: 'update', item: { amount: 2, unit: '봉' } })
  expect(counted.type === 'update' && counted.item.uncounted).toBeFalsy()

  const add = (text: string, past: Item[] = []) => {
    const command = parseVoice(text, [], today, true, { past })
    return command.type === 'add' && [command.item.name, !!command.item.uncounted, command.item.amount]
  }
  expect(add('후추 수량 없이 추가해 줘')).toEqual(['후추', true, 1])
  expect(add('소금 추가', [salt])).toEqual(['소금', true, 1])
  expect(add('소금 세 개 추가', [salt])).toEqual(['소금', false, 3])
  expect(add('후추 추가')).toEqual(['후추', false, 1])
  const heard = parseList('소금 수량 없이, 우유 두 개', [], today)
  expect(heard.map((h) => h.type === 'item' && [h.name, !!h.amount?.uncounted])).toEqual([
    ['소금', true],
    ['우유', false],
  ])
})

test('수량 없이 등록하고 수량을 적은 물품으로 바꾸기', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await seed(page, [])
  await page.goto('/')
  await click(page, '물품 추가')
  await page.getByLabel('물품 이름').fill('소금')
  await click(page, '사용 안 함')
  await click(page, '수량 없이')
  await expect(page.getByLabel('남은 양', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('최소 유지 수량 (선택)')).toHaveCount(0)
  await expectNoOverflow(page)
  await click(page, '추가하기')
  await expect(card(page, '소금')).toContainText('남은 양 있음')
  await expect(card(page, '소금').getByRole('button', { name: '소금 줄이기' })).toHaveCount(0)
  await expectNoOverflow(page)
  expect((await saved(page)).items[0]).toMatchObject({ amount: 1, unit: '개', uncounted: true })

  await click(page, '소금 수정')
  await click(page, '수량 적기')
  await page.getByLabel('남은 양', { exact: true }).fill('3')
  await click(page, '저장하기')
  await expect(card(page, '소금')).toContainText('3 개')
  expect((await saved(page)).items[0].uncounted).toBeUndefined()
  await undoToast(page)
  await expect(card(page, '소금')).toContainText('있음')
})

test('수량 없는 물품은 합치지 않고, 메뉴 요청문에 수량을 적지 않기', async ({ page }) => {
  await seed(page, [salt])
  await page.goto('/')
  await click(page, '물품 추가')
  await page.getByLabel('물품 이름').fill('소금')
  await click(page, '사용 안 함')
  await click(page, '추가하기')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('수량이 없어 합칠 수 없어요.')
  await expect(dialog).toContainText('수량 모름')
  await click(page, '새 물품으로 등록')
  await expect(card(page, '소금')).toHaveCount(2)

  await click(page, 'AI 메뉴 추천')
  await page.locator('.ingredient-grid button').filter({ hasText: '있음' }).click()
  await expect(page.getByLabel('요청문 미리보기')).toHaveValue(/- 소금 · 실온/)
})
