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
