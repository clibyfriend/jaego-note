import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readBackup } from '../src/inventory'
import { card, click, expectNoOverflow, mockSpeech, hear, saved, seed } from './helpers'

const long = '무항생제 유기농 아주아주 긴 이름의 동물복지 자유방목 유정란 대란'
const items = [
  { id: 'a', name: long, space: '냉장', amount: 9999999, unit: 'ml', packSize: 1000, expiry: '2020-01-05', favorite: true },
  { id: 'b', name: '우유', space: '냉장', amount: 1.5, unit: '병', purchaseDate: '2026-01-01' },
  { id: 'c', name: '휴지', space: '생활용품', amount: 2, unit: '롤' },
]
/** 예전 버전이 저장하던 장보기 목록과 재고 점검일 */
const removed = {
  shopping: [{ id: '감자', name: '감자', amount: 5, unit: '개', household: false }],
  lastAudit: '2026-12-01',
}
const today = new Date().toLocaleDateString('sv')
const more = {
  usage: [{ id: 'u', item: 'h', name: long, unit: 'ml', date: today, used: 9999999, wasted: 9999999, bought: 9999999 }],
  history: [{ id: 'h', name: long, space: '냉장', amount: 9999999, unit: 'g', event: '폐기', date: today }],
  minimums: [
    { id: '휴지', name: '휴지', amount: 9999999, unit: '롤' },
    { id: '우유', name: '우유', amount: 3, unit: '병' },
  ],
}
/** 겹치면 안 되는 떠 있는 요소끼리 겹치지 않는지 확인한다. */
async function expectApart(page: Page, a: string, b: string) {
  const [first, second] = await Promise.all([a, b].map((q) => page.locator(q).boundingBox()))
  expect(first!.y + first!.height <= second!.y || second!.y + second!.height <= first!.y || first!.x + first!.width <= second!.x || second!.x + second!.width <= first!.x).toBe(true)
}

for (const width of [320, 360, 390, 412, 768, 1280])
  test(`${width}px에서 새 화면이 넘치거나 겹치지 않는다`, async ({ page }) => {
    const errors: string[] = []
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
    page.on('pageerror', (error) => errors.push(String(error)))
    await page.setViewportSize({ width, height: 740 })
    await mockSpeech(page)
    await seed(page, items, more)
    await page.goto('/')
    await expectNoOverflow(page)
    if (width <= 540) {
      // 한 줄로 보기를 확인한 뒤 큰 카드로 바꿔 이어서 확인한다.
      await click(page, '한 줄로')
      await expectNoOverflow(page)
    }
    await click(page, '우유 줄이기')
    await click(page, '우유 즐겨찾기')
    await expect(page.locator('.toast')).toBeVisible()
    await expectNoOverflow(page)
    await expectApart(page, '.toast', '.voice-button')
    // 탭은 한 줄에 모두 보인다.
    const tops = await page.getByRole('navigation').getByRole('button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top))
    expect(new Set(tops).size).toBe(1)
    await click(page, '음성으로 추가·수정')
    await hear(page, `우유 두 병, ${long} 세 개, 두부 두 모 세 개`)
    await expect(page.locator('.draft-list')).toBeVisible()
    await expectNoOverflow(page)
    await click(page, '닫기')
    await click(page, '최소 수량')
    await expectNoOverflow(page)
    await click(page, '닫기')
    await click(page, '소비 기록')
    await expect(page.getByRole('region', { name: '월별 요약' })).toContainText('폐기 9,999,999ml')
    await expectNoOverflow(page)
    expect(errors).toEqual([])
  })

test('예전 백업과 새 백업을 모두 읽고 없앤 기능의 자료는 뺀다', async ({ page }) => {
  const upload = (data: object) =>
    page.locator('input[type=file]').setInputFiles({
      ...{ name: 'b.json', mimeType: 'application/json' },
      buffer: Buffer.from(JSON.stringify(data)),
    })
  const old = { title: '예전', warning: 3, items: [items[1]] }
  const full = { ...old, title: '새 백업', items, ...more }
  expect(readBackup(JSON.stringify({ ...full, ...removed }))).toEqual(full)
  for (const wrong of [
    { minimums: [{ ...more.minimums[0], amount: 0 }] },
    { items: [{ ...items[0], favorite: 1 }] },
    { history: [{ ...more.history[0], event: '분실' }] },
    { history: [{ ...more.history[0], id: 'a' }] },
  ])
    expect(() => readBackup(JSON.stringify({ ...full, ...wrong }))).toThrow()
  await page.goto('/')
  await click(page, '설정')
  await upload({ ...full, ...removed })
  await click(page, '교체하기')
  expect(await saved(page)).toEqual(full)
  // 소비 기록이나 최소 유지 수량이 없던 백업을 불러와도 지금 목록은 지우지 않는다.
  await click(page, '설정')
  await upload(old)
  await click(page, '교체하기')
  expect(await saved(page)).toMatchObject({ ...old, ...more })
})

test('인터넷 없는 단독 파일에서 여러 개 적기를 쓴다', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await seed(page, items, more)
  await page.goto(pathToFileURL('dist/FridgeNote.html').href)
  await click(page, '물품 추가')
  await click(page, '여러 개 적기')
  await page.getByLabel('추가할 물품').fill('라면 5봉, 김 2봉')
  await page.getByRole('dialog').getByRole('button', { name: /확인/ }).click()
  await click(page, '2개 일괄 등록')
  await expect(card(page, '라면')).toBeVisible()
  await click(page, '최근 작업 되돌리기')
  await expect(card(page, '라면')).toHaveCount(0)
  expect(requests.every((url) => url.endsWith('FridgeNote.html'))).toBe(true)
})

test('예전 목록을 열면 물품은 그대로 두고 없앤 메뉴와 자료만 뺀다', async ({ page }) => {
  await seed(page, items, { ...more, ...removed })
  await page.goto('/#audit')
  await expect(page.getByRole('navigation').getByRole('button')).toHaveText(['우리집 재고', 'AI 메뉴 추천', '소비 기록'])
  await expect(page.getByRole('article')).toHaveCount(3)
  await expect(card(page, '휴지')).toContainText('재고 부족')
  await click(page, '최소 수량')
  await page.getByLabel('우유 최소 유지 수량').fill('1')
  await click(page, '우유 기준 저장')
  await click(page, '휴지 기준 삭제')
  await click(page, '닫기')
  await expect(page.locator('.low-stock')).toHaveCount(0)
  expect(await saved(page)).toEqual({ title: '목록', warning: 3, items, ...more, minimums: [{ ...more.minimums[1], amount: 1 }] })
})
