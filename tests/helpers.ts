import { expect, type Page } from '@playwright/test'
import type { Inventory } from '../src/inventory'

export const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
export const card = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
export const toast = (page: Page) => page.locator('.toast')
export const undoToast = (page: Page) => toast(page).getByRole('button', { name: '실행 취소' }).click()
/** 처음 열 때만 정해 둔 목록을 넣는다. 새로고침하면 앱이 저장한 내용을 그대로 쓴다. */
export const seed = (page: Page, items: object[], more: object = {}) =>
  page.addInitScript(
    ([items, more]) => {
      if (localStorage.getItem('fridge-note.v1')) return
      const data = { title: '목록', warning: 3, items, ...more }
      localStorage.setItem('fridge-note.v1', JSON.stringify(data))
    },
    [items, more] as const,
  )
export const saved = (page: Page): Promise<Inventory> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('fridge-note.v1')!))
/** 화면 안의 글자와 버튼이 가로로 넘치거나 잘리지 않는지 확인한다. */
export async function expectNoOverflow(page: Page) {
  const found = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth
    const problems = [...document.querySelectorAll('main *, header *, dialog *, .toast *')]
      .filter((el) => {
        const box = el.getBoundingClientRect()
        if (!box.width || el.closest('.pantry, .hero') || el.closest('svg')) return false
        return box.right > limit + 1 || box.left < -1
      })
      .map((el) => el.className + ': ' + el.textContent?.slice(0, 30))
    if (document.documentElement.scrollWidth > limit) problems.push('가로 스크롤')
    for (const dialog of document.querySelectorAll('dialog'))
      if (dialog.scrollWidth > dialog.clientWidth) problems.push('대화상자 가로 스크롤')
    return problems
  })
  expect(found).toEqual([])
}
export async function mockSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeSpeech {
      onend?: () => void
      start() {
        Object.assign(window, { speech: this })
      }
      stop() {
        this.onend?.()
      }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: FakeSpeech, webkitSpeechRecognition: FakeSpeech })
  })
}
export const hear = (page: Page, text: string) =>
  page.evaluate((transcript) => {
    const { speech } = window as unknown as { speech: { onresult(e: unknown): void; onend(): void } }
    speech.onresult({ results: [Object.assign([{ transcript }], { isFinal: true })] })
    speech.onend()
  }, text)
/** 오늘을 기준으로 기한이 서로 다른 물품 12개를 넣는다. 예전에 앱이 처음 보여 주던 예시 물품과 같다. */
export const seedSamples = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem('fridge-note.guide', 'seen')
    if (localStorage.getItem('fridge-note.v1')) return
    const day = (days: number) => {
      const date = new Date()
      date.setDate(date.getDate() + days)
      return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
    }
    const rows: [string, string, number, number, string][] = [
      ['우유', '냉장', -1, 400, 'ml'],
      ['딸기', '냉장', 0, 250, 'g'],
      ['달걀', '냉장', 2, 7, '개'],
      ['브로콜리', '냉장', 3, 1, '개'],
      ['생연어', '냉동', 5, 300, 'g'],
      ['그릭 요거트', '냉장', 7, 150, 'g'],
      ['식빵', '실온', 8, 5, '장'],
      ['당근', '냉장', 10, 2, '개'],
      ['사과', '실온', 12, 4, '개'],
      ['체다 치즈', '냉장', 14, 8, '장'],
      ['닭가슴살', '냉동', 30, 5, '팩'],
      ['아이스크림', '냉동', 60, 2, '개'],
    ]
    const items = rows.map(([name, space, days, amount, unit], i) => ({
      id: 'example' + i,
      name,
      space,
      expiry: day(days),
      amount,
      unit,
      sample: true,
    }))
    localStorage.setItem('fridge-note.v1', JSON.stringify({ title: '우리집 재고', warning: 3, items }))
  })
