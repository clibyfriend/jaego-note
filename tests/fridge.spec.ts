import { test, expect, type Page } from '@playwright/test'
import { seedSamples } from './helpers'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const click = (page: Page, name: string) => button(page, name).click()
const clearSamples = async (page: Page) => {
  await click(page, '예시 물품 비우기')
  await click(page, '비우기')
}

test('기한 계산, 필터, 검색과 정렬', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T14:59:40Z') })
  await seedSamples(page)
  await page.goto('/')
  const items = page.getByRole('article')
  await expect(items).toHaveCount(12)
  await expect(items.first()).toContainText('2026.12.30')
  await page.locator('.s1').click()
  await expect(items).toHaveCount(3)
  await expect(items.first()).toContainText('오늘까지')
  await page.clock.fastForward(40000)
  await expect(items).toHaveCount(2)
  await page.locator('.s2').click()
  await expect(items).toHaveCount(2)
  await page.locator('.s0').click()
  await click(page, '냉장고')
  await expect(items).toHaveCount(10)
  await click(page, '냉동')
  await expect(items).toHaveCount(3)
  await page.getByLabel('물품 검색').fill('닭')
  await expect(items).toHaveCount(1)
  await click(page, '전체')
  await page.getByLabel('물품 검색').fill('')
  await page.getByLabel('정렬').selectOption('이름순')
  await expect(items.first()).toContainText('그릭 요거트')
  await click(page, '설정')
  await page.getByLabel('기한 임박 기준').selectOption('7')
  await click(page, '저장하기')
  await expect(page.locator('.s1')).toContainText('5개')
})

test('외부 파일 없이 모바일 크기에서 추가, 수정, 저장, 삭제', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await seedSamples(page)
  await page.goto(pathToFileURL('dist/FridgeNote.html').href)
  await click(page, '한 줄로') // 큰 카드로 보기
  await click(page, '물품 추가')
  await page.getByLabel('물품 이름').fill('검은콩 두유')
  await click(page, '+7일')
  await expect(page.getByLabel('전체 용량')).toHaveCount(0)
  await page.getByLabel('단위').selectOption('ml')
  await page.getByLabel('남은 양', { exact: true }).fill('')
  await click(page, '추가하기')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByLabel('남은 양', { exact: true }).fill('250')
  await click(page, '추가하기')
  await clearSamples(page)
  const only = page.getByRole('article')
  await expect(only).toHaveCount(1)
  await expect(only).toContainText('D-7')
  await click(page, '검은콩 두유 줄이기')
  await expect(only).toContainText('남은 양 200 ml')
  await page.reload()
  await expect(only).toContainText('남은 양 200 ml')
  await click(page, '검은콩 두유 늘리기')
  await click(page, '검은콩 두유 늘리기')
  await expect(only).toContainText('남은 양 300 ml')
  await click(page, '검은콩 두유 수정')
  await page.getByRole('dialog').getByRole('button', { name: '팬트리' }).click()
  await page.getByLabel('단위').selectOption('%')
  await click(page, '저장하기')
  await expect(only).toContainText('남은 양 100 %')
  await expect(page.getByRole('button', { name: '검은콩 두유 늘리기' })).toBeDisabled()
  await expect(only).toContainText('팬트리')
  await click(page, '검은콩 두유 더보기')
  await click(page, '물품 삭제')
  await click(page, '물품 삭제')
  await page.reload()
  await expect(only).toHaveCount(0)
  await expect(page.getByText('등록한 물품이 없어요')).toBeVisible()
  expect(requests.every((url) => url.endsWith('FridgeNote.html'))).toBeTruthy()
})

test('소비 완료, 삭제 및 백업 검증', async ({ page }) => {
  await seedSamples(page)
  await page.goto('/')
  await click(page, '브로콜리 줄이기')
  await click(page, '소비 완료')
  await click(page, '달걀 더보기')
  await click(page, '물품 삭제')
  await click(page, '물품 삭제')
  await expect(page.getByRole('article')).toHaveCount(10)
  await click(page, '설정')
  const pending = page.waitForEvent('download')
  await click(page, '백업 저장')
  const path = await (await pending).path()
  const file = await readFile(path)
  await click(page, '닫기')
  await clearSamples(page)
  await click(page, '설정')
  const input = page.locator('input[type=file]')
  await input.setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(page.getByRole('alert')).toBeVisible()
  await input.setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: file })
  await click(page, '교체하기')
  await expect(page.getByRole('article')).toHaveCount(10)
})

test('좁은 화면에서 가로 스크롤 없이 사용', async ({ page }) => {
  await seedSamples(page)
  await page.goto('/')
  await click(page, '물품 추가')
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 750 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(await page.locator('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toEqual(0)
  }
})

test('전체 용량이 있는 예전 백업을 불러와 남은 양만 표시', async ({ page }) => {
  await seedSamples(page)
  await page.goto('/')
  await expect(page).toHaveTitle('우리집 재고 노트')
  const base = { space: '냉장', unit: 'g', amount: 100 }
  const upload = async (items: object[]) => {
    await page.locator('input[type=file]').setInputFiles({
      name: 'old.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: '예전 목록', warning: 3, items, history: [] })),
    })
  }
  await click(page, '설정')
  await upload([{ ...base, id: 'both', name: '잘못된 날짜', expiry: '2099-01-01', purchaseYear: 2024 }])
  await expect(page.getByRole('alert')).toBeVisible()
  await upload([{ ...base, id: 'old', name: '예전 버터', total: 100, expiry: '2099-01-01' }])
  await click(page, '교체하기')
  const item = page.getByRole('article')
  await expect(item).toContainText('남은 양 100 g')
  await click(page, '예전 버터 늘리기')
  await expect(item).toContainText('남은 양 150 g')
})
