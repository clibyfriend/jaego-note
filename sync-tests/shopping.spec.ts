import { expect, test, type Browser, type Page } from '@playwright/test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import { add, click, signIn } from './helpers'

const app = 'http://127.0.0.1:4183/'
const phoneSize = { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true }
const card = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
const toast = (page: Page) => page.locator('.toast')
const email = (name: string) => name + Date.now() + '@example.test'
async function phoneOf(browser: Browser, account: string, create = false) {
  const phone = await browser.newPage(phoneSize)
  await phone.goto(app)
  await signIn(phone, account, create)
  await click(phone, '한 줄로') // 큰 카드로 보기
  return phone
}

test('다른 기기의 변경을 덮어쓰지 않고 되돌린다', async ({ browser, page }) => {
  const account = email('undo')
  await page.goto('/')
  await signIn(page, account, true)
  for (const name of ['사과', '두부']) await add(page, name)
  const phone = await phoneOf(browser, account)
  await expect(card(phone, '두부')).toBeVisible()

  // 한 물품을 되돌려도 그사이 다른 기기에서 바꾼 다른 물품은 그대로 둔다.
  await click(page, '두부 더보기')
  await click(page, '소비 완료')
  await click(page, '소비 완료')
  await expect(card(phone, '두부')).toHaveCount(0)
  await click(phone, '사과 줄이기')
  await expect(card(page, '사과')).toContainText('남은 양 9 개')
  await toast(page).getByRole('button', { name: '실행 취소' }).click()
  await expect(card(phone, '두부')).toContainText('남은 양 10 개')
  await expect(card(phone, '사과')).toContainText('남은 양 9 개')

  // 되돌리기 전에 다른 기기에서 고친 물품은 되돌리지 않는다.
  await click(page, '두부 즐겨찾기')
  await expect(phone.getByRole('button', { name: '두부 즐겨찾기' })).toHaveAttribute('aria-pressed', 'true')
  await click(phone, '두부 줄이기')
  await expect(card(page, '두부')).toContainText('남은 양 9 개')
  await toast(page).getByRole('button', { name: '실행 취소' }).click()
  await expect(toast(page)).toContainText('되돌리지 않았어요')
  await expect(phone.getByRole('button', { name: '두부 즐겨찾기' })).toHaveAttribute('aria-pressed', 'true')
  // 양만 바꾼 작업은 다른 기기의 다른 물품과 함께 합쳐 되돌린다.
  await click(phone, '최근 작업 되돌리기')
  await expect(card(page, '두부')).toContainText('남은 양 10 개')
  await phone.close()
})

test('장보기와 새 필드의 접근 규칙, 큰 목록 저장', async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-fridge-note',
    firestore: { host: '127.0.0.1', port: 8180 },
  })
  try {
    const run = Date.now().toString(36)
    const owner = 'owner' + run
    const db = (name: string) =>
      env
        .authenticatedContext(name + run, {
          email: name + '@example.test',
          firebase: { sign_in_provider: 'google.com', identities: {} },
        })
        .firestore() as unknown as Firestore
    const [mine, reader, editor, stranger] = ['owner', 'reader', 'editor', 'stranger'].map(db)
    const nobody = env.unauthenticatedContext().firestore() as unknown as Firestore
    await env.withSecurityRulesDisabled(async (ctx) => {
      const admin = ctx.firestore() as unknown as Firestore
      for (const role of ['read', 'edit']) {
        const id = (role === 'read' ? 'reader' : 'editor') + run
        await setDoc(doc(admin, 'memberships', id), { owner, role })
      }
    })
    const at = (from: Firestore, id: string, list = 'shopping') => doc(from, 'users', owner, list, id)
    const egg = { id: '달걀', name: '계란', amountMilli: 10000, unit: '개', household: false, order: 1 }
    const least = { id: '달걀', name: '계란', amountMilli: 5000, unit: '개', order: 1 }
    const full = { ...egg, auto: true, note: '큰 것', query: '유정란', done: '2026-12-27', doneBy: '가족' }

    for (const from of [mine, editor]) {
      await assertSucceeds(setDoc(at(from, 's-1'), full))
      await assertSucceeds(updateDoc(at(from, 's-1'), { amountMilli: 5000 }))
      await assertSucceeds(setDoc(at(from, 'm-1'), { ...least, skipped: '2026-12-27' }))
      await assertSucceeds(setDoc(at(from, 'audit'), { date: '2026-12-27' }))
      await assertSucceeds(deleteDoc(at(from, 's-1')))
    }
    await assertSucceeds(setDoc(at(mine, 's-1'), egg))
    for (const from of [mine, editor, reader]) await assertSucceeds(getDocs(collection(from, 'users', owner, 'shopping')))
    for (const from of [stranger, nobody]) await assertFails(getDocs(collection(from, 'users', owner, 'shopping')))
    for (const from of [reader, stranger, nobody]) {
      await assertFails(setDoc(at(from, 's-2'), egg))
      await assertFails(updateDoc(at(from, 's-1'), { done: '2026-12-27' }))
      await assertFails(deleteDoc(at(from, 's-1')))
      await assertFails(setDoc(at(from, 'm-2'), least))
      await assertFails(setDoc(at(from, 'audit'), { date: '2026-12-27' }))
    }
    const wrong: [string, object][] = [
      ['x-1', egg],
      ['s-2', { ...egg, extra: 1 }],
      ['s-2', { ...egg, amountMilli: 0 }],
      ['s-2', { ...egg, unit: '판' }],
      ['s-2', { ...egg, done: true }],
      ['s-2', { ...egg, note: '가'.repeat(101) }],
      ['s-2', least],
      ['m-2', egg],
      ['m-2', { ...least, name: '' }],
      ['audit', { date: '오늘' }],
    ]
    for (const [id, fields] of wrong) await assertFails(setDoc(at(mine, id), fields))

    const item = { id: 'a', name: '두부', space: '냉장', unit: '모', amountMilli: 1000, order: 1 }
    await assertSucceeds(setDoc(at(mine, 'i-a', 'fridge'), { ...item, favorite: true }))
    await assertFails(setDoc(at(mine, 'i-a', 'fridge'), { ...item, favorite: '예' }))
    await assertSucceeds(setDoc(at(mine, 'i-a', 'fridge'), { ...item, uncounted: true }))
    await assertFails(setDoc(at(mine, 'i-a', 'fridge'), { ...item, uncounted: '예' }))

    // 물품 200개를 한 번에 바꾸거나 되돌려도 규칙의 한도에 걸리지 않는다.
    const ids = Array.from({ length: 200 }, (_, i) => String(i))
    const usage = { unit: '모', date: '2026-12-27', wastedMilli: 0, boughtMilli: 0, name: '두부' }
    const batch = writeBatch(editor)
    for (const id of ids) batch.set(at(editor, 'i-' + id, 'fridge'), { ...item, id, favorite: true })
    await assertSucceeds(batch.commit())
    await assertSucceeds(
      runTransaction(editor, async (change) => {
        await Promise.all(ids.map((id) => change.get(at(editor, 'i-' + id, 'fridge'))))
        for (const id of ids) {
          change.update(at(editor, 'i-' + id, 'fridge'), { amountMilli: 500 })
          change.set(at(editor, id, 'usage'), { ...usage, id, item: id, usedMilli: 500 }, { merge: true })
        }
        change.set(at(editor, 'audit'), { date: '2026-12-27' })
      }),
    )
  } finally {
    await env.cleanup()
  }
})
