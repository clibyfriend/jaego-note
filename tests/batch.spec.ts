import { expect, test, type Page } from '@playwright/test'
import { card, click, expectNoOverflow, hear, mockSpeech, saved, seed, undoToast } from './helpers'

const rows = (page: Page) => page.locator('.draft-list > li')
const row = (page: Page, name: string) => rows(page).filter({ has: page.getByLabel(name + ' 선택', { exact: true }) })
const names = (page: Page) => page.locator('.draft-text b').allTextContents()
test.use({ viewport: { width: 360, height: 740 } })

test('연속 음성 등록은 확인하고 고른 물품만 한 번에 등록한다', async ({ page }) => {
  await mockSpeech(page)
  await seed(page, [{ id: 'd', name: '두부', space: '냉장', amount: 1, unit: '모' }])
  await page.goto('/')
  await click(page, '음성으로 추가·수정')
  await hear(page, '우유 두 통, 달걀 열 개, 두부 한 모')
  await expect(rows(page)).toHaveCount(3)
  expect(await names(page)).toEqual(['우유', '달걀', '두부'])
  await expectNoOverflow(page)
  expect((await saved(page)).items).toHaveLength(1)

  // 계속 말하면 뒤에 붙고, 다시 들으면 마지막에 말한 묶음만 바뀐다.
  await click(page, '계속 말하기')
  await hear(page, '양파 세 개 그리고 휴지 네 롤')
  await expect(rows(page)).toHaveCount(5)
  await click(page, '다시 듣기')
  await hear(page, '양파 네 개, 치약 두 개')
  await expect(rows(page)).toHaveCount(5)
  await expect(page.locator('.draft-text b')).toHaveText(['우유', '달걀', '두부', '양파', '치약'])

  // 저장하기 전에 고치고, 지우고, 선택을 푼다.
  await click(page, '달걀 고치기')
  await page.getByLabel('남은 양', { exact: true }).fill('12')
  await page.getByRole('dialog').getByRole('button', { name: /저장/ }).click()
  await click(page, '치약 목록에서 빼기')
  await page.getByLabel('양파 선택').uncheck()
  await row(page, '두부').getByRole('button', { name: /모 · 날짜 없음/ }).click()
  await page.getByLabel('우유 소비기한').fill('2099-03-01')
  await click(page, '3개 일괄 등록')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const { items } = await saved(page)
  expect(items.map((i) => [i.name, i.amount, i.unit, i.expiry]).sort()).toEqual([
    ['달걀', 12, '개', undefined],
    ['두부', 2, '모', undefined],
    ['우유', 2, '통', '2099-03-01'],
  ])
  await undoToast(page)
  await expect(card(page, '우유')).toHaveCount(0)
  expect((await saved(page)).items.map((i) => [i.name, i.amount])).toEqual([['두부', 1]])
})

test('알아듣지 못한 말은 버리지 않고 고칠 때까지 등록하지 않는다', async ({ page }) => {
  await mockSpeech(page)
  await seed(page, [])
  await page.goto('/')
  await click(page, '음성으로 추가·수정')
  await hear(page, '사과 세 개, 우유 두 통 세 개, 양파 감자 휴지')
  await expect(page.locator('.draft-list .unknown')).toHaveCount(1)
  const submit = page.getByRole('button', { name: /일괄 등록/ })
  await expect(submit).toBeDisabled()
  await page.getByLabel('알아듣지 못한 말').fill('우유 두 통')
  await click(page, '다시 읽기')
  // 띄어 말하지 않은 이름은 한 물품으로 읽되 확인을 받는다.
  await expect(submit).toBeDisabled()
  await expect(row(page, '양파 감자 휴지')).toContainText('여러 물품을 하나로 읽었을 수 있어요')
  await click(page, '양파 감자 휴지 목록에서 빼기')
  await click(page, '2개 일괄 등록')
  expect((await saved(page)).items.map((i) => i.name).sort()).toEqual(['사과', '우유'])
})

test('여러 개 적기로 마이크 없이 같은 목록을 확인한다', async ({ page }) => {
  await seed(page, [])
  await page.goto('/')
  await click(page, '물품 추가')
  await click(page, '여러 개 적기')
  await page.getByLabel('추가할 물품').fill('우유 1통, 우유 2통, 라면 5봉 팬트리')
  await page.getByRole('dialog').getByRole('button', { name: /확인/ }).click()
  await expect(rows(page)).toHaveCount(3)
  await click(page, '합치기')
  await expect(rows(page)).toHaveCount(2)
  await click(page, '2개 일괄 등록')
  expect((await saved(page)).items.map((i) => [i.name, i.amount, i.unit, i.space])).toEqual([
    ['우유', 3, '통', '냉장'],
    ['라면', 5, '봉', '실온'],
  ])
})
