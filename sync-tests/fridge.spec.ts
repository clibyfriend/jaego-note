import { expect, test } from '@playwright/test'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import { add, click, signIn, synced } from './helpers'
import { seedSamples } from '../tests/helpers'

test('Google 로그인 후 PC와 휴대폰의 변경 사항 공유 및 계정 격리', async ({ browser, page }) => {
  const email = 'sync' + Date.now() + '@example.test'
  const phone = await browser.newPage({
    viewport: { width: 360, height: 760 },
    isMobile: true,
    hasTouch: true,
  })
  // 예전에 넣어 둔 예시 물품은 계정에 올리지 않고 이 브라우저에만 남긴다.
  await seedSamples(page)
  await page.goto('/')
  await add(page, '기존 목록')
  await signIn(page, email, true)
  await expect(page.getByRole('article')).toHaveCount(0)
  await page.locator('.account-btn').click()
  await click(page, '이 브라우저의 물품과 기록 1개 가져오기')
  await synced(page)
  await expect(page.getByRole('article')).toHaveCount(1)
  await phone.goto('http://127.0.0.1:4183/')
  await signIn(phone, email)
  await click(phone, '한 줄로') // 큰 카드로 보기
  await expect(phone.getByRole('article', { name: '기존 목록' })).toBeVisible()
  await Promise.all([add(page, '치즈'), add(phone, '사과')])
  for (const p of [page, phone]) await expect(p.getByRole('article')).toHaveCount(3)
  await Promise.all([click(page, '치즈 줄이기'), click(phone, '치즈 줄이기')])
  for (const p of [page, phone]) await expect(p.getByRole('article', { name: '치즈' })).toContainText('8 개')
  await click(phone, '사과 더보기')
  await click(phone, '소비 완료')
  await click(phone, '소비 완료')
  await expect(page.getByRole('article', { name: '사과' })).toHaveCount(0)
  await phone.getByRole('button', { name: '최근 작업 되돌리기' }).click()
  await expect(page.getByRole('article', { name: '사과' })).toBeVisible()
  await expect(phone.getByRole('article', { name: '사과' })).toBeVisible()
  await click(phone, '치즈 수정')
  await click(phone, '구매일')
  await phone.locator('input[aria-label="구매일"]').fill('2024-03-05')
  await phone.getByLabel('새 태그 이름').fill('토스트용')
  await click(phone, '태그 추가')
  await click(phone, '저장하기')
  await expect(page.getByRole('article', { name: '치즈' })).toContainText('#토스트용')
  await expect(page.getByRole('article', { name: '치즈' })).toContainText('2024.03.05 구매')
  await click(page, 'AI 메뉴 추천')
  await click(page, '토스트용')
  await page.locator('.ingredient-grid button').filter({ hasText: '치즈' }).click()
  await click(phone, '치즈 줄이기')
  await expect(page.getByLabel('요청문 미리보기')).toHaveValue(/남은 양 7개/)
  await click(page, '우리집 재고')
  await click(page, '치즈 수정')
  await click(page, '소비기한')
  await click(page, '+3일')
  await click(page, '저장하기')
  await expect(phone.getByRole('article', { name: '치즈' })).toContainText('D-3')
  await click(phone, '치즈 수정')
  await click(phone, '사용 안 함')
  await click(phone, '저장하기')
  await expect(page.getByRole('article', { name: '치즈' })).not.toContainText('D-3')
  await click(phone, '치즈 수정')
  await phone.getByLabel('단위').selectOption('g')
  await phone.getByLabel('남은 양', { exact: true }).fill('250')
  await phone.getByLabel('한 통 용량').fill('200')
  await click(phone, '저장하기')
  const cheese = page.getByRole('article', { name: '치즈' })
  await expect(cheese).toContainText('1통 + 50g')
  await Promise.all([click(page, '치즈 한 통 더하기'), click(phone, '치즈 한 통 더하기')])
  await expect(cheese).toContainText('3통 + 50g')
  await click(phone, '치즈 수정')
  await phone.getByLabel('한 통 용량').fill('')
  await click(phone, '저장하기')
  await expect(cheese).toContainText('650 g')
  await click(phone, '치즈 수정')
  await click(phone, '수량 없이')
  await click(phone, '저장하기')
  await expect(cheese).toContainText('있음')
  await synced(phone)
  await click(page, '치즈 수정')
  await click(page, '수량 적기')
  await page.getByLabel('남은 양', { exact: true }).fill('4')
  await click(page, '저장하기')
  await expect(phone.getByRole('article', { name: '치즈' })).toContainText('4 개')
  await synced(page)
  await click(page, '설정')
  await page.getByLabel('우리집 이름', { exact: true }).fill('동기화 확인')
  await click(page, '저장하기')
  await expect(phone.locator('h1')).toHaveText('동기화 확인')
  await phone.context().setOffline(true)
  await click(phone, '사과 줄이기')
  await expect(phone.getByRole('article', { name: '사과' })).toContainText('9 개')
  await phone.context().setOffline(false)
  await expect(page.getByRole('article', { name: '사과' })).toContainText('9 개', { timeout: 20000 })
  await page.reload()
  await synced(page)
  await expect(page.getByRole('article')).toHaveCount(3)
  await click(page, '동기화 완료')
  await click(page, '로그아웃')
  await expect(page.getByRole('article')).toHaveCount(13)
  await signIn(page, 'other' + email, true)
  await expect(page.getByRole('article')).toHaveCount(0)
  await phone.close()
})
test('로그인하지 않은 사용자 및 다른 계정의 읽기·쓰기 차단', async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-fridge-note',
    firestore: { host: '127.0.0.1', port: 8180 },
  })
  try {
    const identity = { firebase: { sign_in_provider: 'google.com', identities: {} } }
    const owner = env.authenticatedContext('owner', identity)
    const path = 'users/owner/fridge/settings'
    const prefs = { title: '테스트', warning: 3 }
    await assertSucceeds(setDoc(doc(owner.firestore(), path), prefs))
    for (const ctx of [
      env.unauthenticatedContext(),
      env.authenticatedContext('other', identity),
      env.authenticatedContext('owner'),
    ]) {
      const ref = doc(ctx.firestore(), path)
      await assertFails(getDoc(ref))
      await assertFails(setDoc(ref, prefs))
      await assertFails(deleteDoc(ref))
    }
    await assertFails(setDoc(doc(owner.firestore(), path), { ...prefs, warning: -1 }))
    const save = (fields: object) =>
      setDoc(doc(owner.firestore(), 'users/owner/fridge/i-a'), {
        ...{ id: 'a', name: '소금', space: '실온', unit: 'g', amountMilli: 500000, order: 1 },
        ...fields,
      })
    await assertSucceeds(save({}))
    await assertSucceeds(save({ purchaseYear: 2024 }))
    await assertSucceeds(save({ expiry: '2099-01-01', total: 100 }))
    await assertFails(save({ expiry: '2099-01-01', purchaseYear: 2024 }))
    await assertSucceeds(save({ purchaseDate: '2024-03-05' }))
    await assertFails(save({ purchaseDate: '2024' }))
    await assertFails(save({ purchaseDate: '2024-03-05', purchaseYear: 2024 }))
    await assertFails(save({ purchaseDate: '2024-03-05', expiry: '2099-01-01' }))
    await assertFails(save({ expiry: 'soon' }))
    await assertFails(save({ amountMilli: 0 }))
    await assertSucceeds(save({ space: '생활용품' }))
    await assertFails(save({ space: '창고' }))
    await assertSucceeds(save({ packSize: 1000 }))
    for (const packSize of [0, -1, '1000', 1e8]) await assertFails(save({ packSize }))
    await assertFails(save({ unit: '%' }))
  } finally {
    await env.cleanup()
  }
})

test('두 기기에서 줄인 양을 소비 집계로 합치기', async ({ browser, page }) => {
  const email = 'usage' + Date.now() + '@example.test'
  const phone = await browser.newPage()
  await page.goto('/')
  await signIn(page, email, true)
  await add(page, '달걀')
  await phone.goto('http://127.0.0.1:4183/')
  await signIn(phone, email)
  await expect(phone.getByRole('article', { name: '달걀' })).toBeVisible()
  await Promise.all([click(page, '달걀 줄이기'), click(phone, '달걀 줄이기')])
  for (const p of [page, phone]) {
    await expect(p.getByRole('article', { name: '달걀' })).toContainText('8 개')
    await click(p, '소비 기록')
    const summary = p.getByRole('region', { name: '월별 요약' })
    await expect(summary).toContainText('소비 2개')
    await expect(summary).toContainText('구매 10개')
  }
  await page.reload()
  await expect(page.getByRole('region', { name: '월별 요약' })).toContainText('소비 2개')
  await click(page, '우리집 재고')
  await click(page, '달걀 더보기')
  await click(page, '소비 완료')
  await click(page, '소비 완료')
  await expect(phone.getByRole('region', { name: '월별 요약' })).toContainText('소비 10개')
  await click(phone, '달걀 기록 삭제')
  await phone.getByRole('dialog').getByRole('button', { name: '기록 삭제', exact: true }).click()
  await click(page, '소비 기록')
  for (const p of [page, phone])
    await expect(p.getByRole('region', { name: '월별 요약' })).toContainText('집계된 내용이 없어요')
  await phone.close()
})

test('계정에 남은 장보기만 지우고 물품, 소비 기록, 집계와 최소 유지 수량은 그대로 둔다', async ({ page }) => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-fridge-note',
    firestore: { host: '127.0.0.1', port: 8180 },
  })
  try {
    const name = '달걀' + Date.now()
    await page.goto('/')
    await signIn(page, 'records' + Date.now() + '@example.test', true)
    await add(page, name)
    await synced(page)
    await env.withSecurityRulesDisabled(async (admin) => {
      const db = admin.firestore() as unknown as Firestore
      const found = await getDocs(query(collectionGroup(db, 'fridge'), where('name', '==', name)))
      const mine = found.docs[0].ref.parent
      const [shopping, usage] = ['shopping', 'usage'].map((list) => collection(mine.parent!, list))
      const old = { space: '냉장', unit: '개', amountMilli: 1000, order: 1, date: '2026-12-01' }
      const batch = writeBatch(db)
      batch.set(doc(shopping, 's-우유'), { id: '우유', name: '우유', amountMilli: 1000, unit: '개', household: false, order: 1 })
      batch.set(doc(shopping, 'm-우유'), { id: '우유', name: '우유', amountMilli: 1000, unit: '개', order: 1 })
      batch.set(doc(shopping, 'audit'), { date: '2026-12-01' })
      for (let i = 0; i < 450; i++)
        batch.set(doc(mine, 'i-old' + i), { ...old, id: 'old' + i, name: '기록' + i, event: i % 2 ? '폐기' : '소비 완료' })
      await batch.commit()
      const counts = writeBatch(db)
      for (let i = 0; i < 450; i++)
        counts.set(doc(usage, 'u' + i), {
          ...{ id: 'u' + i, item: 'a', name: '우유', unit: '개', date: '2025-01-01' },
          ...{ usedMilli: 1000, wastedMilli: 0, boughtMilli: 0 },
        })
      await counts.commit()
      await page.reload()
      await expect.poll(async () => (await getDocs(shopping)).docs.map((row) => row.id).sort()).toEqual(['audit', 'm-우유'])
      await expect.poll(async () => (await getDocs(mine)).docs.filter((row) => row.id.startsWith('i-')).length).toBe(451)
      // 물품을 추가할 때 생긴 구매 집계 한 건이 더 있다.
      expect((await getDocs(usage)).size).toBe(451)
    })
    await page.reload()
    await synced(page)
    await expect(page.getByRole('article')).toHaveCount(1)
    await expect(page.getByRole('article', { name })).toContainText('10 개')
    await click(page, '소비 기록')
    await expect(page.getByRole('article')).toHaveCount(450)
  } finally {
    await env.cleanup()
  }
})

test('소비 집계의 접근 규칙', async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-fridge-note',
    firestore: { host: '127.0.0.1', port: 8180 },
  })
  try {
    const identity = { firebase: { sign_in_provider: 'google.com', identities: {} } }
    const run = Date.now()
    const as = (name: string) => env.authenticatedContext(name + run, identity).firestore()
    await env.withSecurityRulesDisabled(async (admin) => {
      for (const role of ['read', 'edit'])
        await setDoc(doc(admin.firestore(), 'memberships', role + run), { owner: 'owner' + run, role })
    })
    const path = 'users/owner' + run + '/usage/a'
    const row = {
      ...{ id: 'a', item: 'milk', name: '우유', unit: 'ml', date: '2026-12-27' },
      ...{ usedMilli: 50000, wastedMilli: 0, boughtMilli: 0 },
    }
    for (const name of ['owner', 'edit']) {
      await assertSucceeds(setDoc(doc(as(name), path), row))
      await assertSucceeds(getDoc(doc(as(name), path)))
    }
    await assertSucceeds(getDoc(doc(as('read'), path)))
    for (const name of ['read', 'other']) {
      await assertFails(setDoc(doc(as(name), path), row))
      await assertFails(deleteDoc(doc(as(name), path)))
    }
    await assertFails(getDoc(doc(as('other'), path)))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), path)))
    for (const wrong of [{ usedMilli: 0.5 }, { date: '오늘' }, { unit: '줄' }, { name: '' }, { extra: 1 }])
      await assertFails(setDoc(doc(as('owner'), path), { ...row, ...wrong }))
  } finally {
    await env.cleanup()
  }
})
