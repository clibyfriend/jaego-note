import { expect, type Page } from '@playwright/test'

export const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
export const synced = (page: Page) => expect(page.getByRole('button', { name: '동기화 완료' })).toBeVisible()
export async function signIn(page: Page, email: string, create = false) {
  await page.locator('.account-btn').click()
  await login(page, email, create)
  await synced(page)
}
/** 열려 있는 로그인 버튼으로 로그인한다. */
export async function login(page: Page, email: string, create = false) {
  const pending = page.waitForEvent('popup')
  await click(page, 'Google로 로그인')
  const popup = await pending
  await popup.waitForLoadState()
  expect(new URL(popup.url()).origin).toBe('http://127.0.0.1:9199')
  if (create) {
    await click(popup, 'Add new account')
    await popup.getByRole('textbox').first().fill(email)
    await click(popup, 'Sign in with Google.com')
  } else await popup.getByText(email, { exact: false }).click()
}
export async function add(page: Page, name: string) {
  await click(page, '물품 추가')
  await page.getByLabel('물품 이름').fill(name)
  await click(page, '+7일')
  await page.getByLabel('남은 양', { exact: true }).fill('10')
  await click(page, '추가하기')
  await expect(page.getByRole('article', { name })).toBeVisible()
}
/** 가족 초대 링크를 만든다. 가족 창은 열어 둔다. */
export async function createInvite(page: Page, role: string) {
  await page.locator('.family-chip').click()
  await click(page, role)
  await click(page, '초대 링크 만들기')
  const link = await page.getByLabel('초대 링크').inputValue()
  expect(link).toMatch(/#join=[0-9A-Za-z]{22}$/)
  return link
}
