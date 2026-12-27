import { expect, test, type Page } from '@playwright/test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import { add, click, createInvite, login, signIn } from './helpers'

const app = 'http://127.0.0.1:4183/'
const item = (page: Page, name: string) => page.getByRole('article', { name, exact: true })

test('가족 초대, 권한 변경, 나가기와 내보내기', async ({ browser, page }) => {
  const stamp = Date.now()
  const [ownerEmail, familyEmail] = ['owner' + stamp + '@example.test', 'family' + stamp + '@example.test']
  const family = await browser.newPage({
    viewport: { width: 360, height: 760 },
    isMobile: true,
    hasTouch: true,
  })
  await page.goto('/')
  await signIn(page, ownerEmail, true)
  await add(page, '가족 우유')
  const link = await createInvite(page, '보기만')
  await expect(page.getByRole('region', { name: '보낸 초대' })).toContainText('보기만')

  await family.goto(app)
  await signIn(family, familyEmail, true)
  await add(family, '내 치즈')
  await family.goto(link)
  await expect(family.getByRole('dialog')).toContainText(ownerEmail)
  expect(family.url()).not.toContain('join')
  await click(family, '함께 쓰기')
  await expect(item(family, '가족 우유')).toBeVisible()
  await expect(item(family, '내 치즈')).toHaveCount(0)
  await expect(family.locator('.family-chip')).toContainText('보기만')
  await expect(
    family.getByRole('button', { name: /물품 추가|더보기|줄이기|늘리기|수정|이름 변경/ }),
  ).toHaveCount(0)
  await click(family, '설정')
  await expect(family.getByLabel('우리집 이름')).toBeDisabled()
  await expect(family.getByRole('button', { name: /저장하기|불러오기/ })).toHaveCount(0)
  await family.getByRole('button', { name: '닫기' }).first().click()

  const members = page.getByRole('region', { name: '함께 쓰는 가족' })
  await expect(members).toContainText(familyEmail)
  await expect(page.getByRole('region', { name: '보낸 초대' })).toHaveCount(0)
  await page.getByLabel(familyEmail + ' 권한').selectOption('edit')
  await expect(family.locator('.family-chip')).toContainText('편집 가능')
  await add(family, '가족 사과')
  await click(page, '닫기')
  await expect(item(page, '가족 사과')).toBeVisible()
  await click(family, '가족 우유 줄이기')
  await expect(item(page, '가족 우유')).toContainText('남은 양 9 개')

  await family.locator('.family-chip').click()
  await click(family, '가족 재고에서 나가기')
  await click(family, '나가고 우리집 재고 쓰기')
  await expect(item(family, '내 치즈')).toBeVisible()
  await expect(item(family, '가족 우유')).toHaveCount(0)
  await expect(item(page, '가족 사과')).toBeVisible()

  await family.goto(link)
  await expect(family.getByRole('alert')).toContainText('이미 사용했거나 만료된 초대')
  await family.getByRole('dialog').getByRole('button', { name: '닫기' }).last().click()
  const second = await createInvite(page, '편집 가능')
  await family.goto(second)
  await click(family, '함께 쓰기')
  await expect(item(family, '가족 우유')).toBeVisible()
  await click(page, familyEmail + ' 내보내기')
  await click(page, '내보내기')
  await expect(item(family, '내 치즈')).toBeVisible()
  await expect(item(family, '가족 우유')).toHaveCount(0)
  await expect(members).toContainText('아직 함께 쓰는 가족이 없어요')
  await family.close()
})

test('로그인하지 않은 가족이 초대 링크로 참여', async ({ browser, page }) => {
  const stamp = Date.now()
  await page.goto('/')
  await signIn(page, 'host' + stamp + '@example.test', true)
  await add(page, '두부')
  const link = await createInvite(page, '편집 가능')
  const guest = await browser.newPage()
  await guest.goto(link)
  await expect(guest.getByRole('dialog')).toContainText('가족 재고를 함께 쓰는 초대를 받았어요')
  await login(guest, 'guest' + stamp + '@example.test', true)
  await click(guest, '함께 쓰기')
  await expect(item(guest, '두부')).toBeVisible()
  await guest.reload()
  await expect(item(guest, '두부')).toBeVisible()
  await expect(guest.getByRole('dialog')).toHaveCount(0)
  await guest.close()
})

test('가족 초대와 권한의 접근 규칙', async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-fridge-note',
    firestore: { host: '127.0.0.1', port: 8180 },
  })
  try {
    const run = Date.now().toString(16)
    const code = (n: number) => (run + n).padStart(32, '0')
    const user = (name: string) => {
      const identity = {
        email: name + '@example.test',
        firebase: { sign_in_provider: 'google.com' as const, identities: {} },
      }
      const uid = name + run
      return {
        uid,
        email: identity.email,
        db: env.authenticatedContext(uid, identity).firestore() as unknown as Firestore,
      }
    }
    const [owner, reader, editor, stranger] = ['owner', 'reader', 'editor', 'stranger'].map(user)
    const invite = (from: typeof owner, n: number, fields: object = {}) =>
      setDoc(doc(from.db, 'invites', code(n)), {
        owner: owner.uid,
        ownerEmail: owner.email,
        role: 'read',
        expires: Timestamp.fromMillis(Date.now() + 7 * 86400000),
        ...fields,
      })
    const join = (who: typeof owner, n: number, fields: object = {}, consume = true, id = who.uid) => {
      const batch = writeBatch(who.db)
      batch.set(doc(who.db, 'memberships', id), {
        owner: owner.uid,
        ownerEmail: owner.email,
        role: 'read',
        code: code(n),
        email: who.email,
        joined: serverTimestamp(),
        ...fields,
      })
      if (consume) batch.delete(doc(who.db, 'invites', code(n)))
      return batch.commit()
    }
    const milk = { id: 'a', name: '우유', space: '냉장', unit: '개', amountMilli: 1000, order: 1 }
    const fridge = (who: typeof owner) => doc(who.db, 'users', owner.uid, 'fridge', 'i-a')
    await assertSucceeds(setDoc(fridge(owner), milk))

    // 초대는 본인 이름으로, 정해진 기간과 권한으로만 만든다.
    await assertSucceeds(invite(owner, 1))
    await assertSucceeds(invite(owner, 2, { role: 'edit' }))
    await assertFails(invite(stranger, 3))
    await assertFails(invite(owner, 3, { role: 'owner' }))
    await assertFails(invite(owner, 3, { ownerEmail: 'fake@example.test' }))
    await assertFails(invite(owner, 3, { expires: Timestamp.fromMillis(Date.now() + 30 * 86400000) }))
    await assertFails(updateDoc(doc(owner.db, 'invites', code(1)), { role: 'edit' }))
    await assertSucceeds(getDoc(doc(reader.db, 'invites', code(1))))
    await assertFails(getDocs(query(collection(stranger.db, 'invites'), where('owner', '==', owner.uid))))
    await assertFails(getDocs(collection(stranger.db, 'invites')))
    await assertFails(
      getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, 'invites', code(1))),
    )
    await assertFails(deleteDoc(doc(stranger.db, 'invites', code(1))))

    // 초대 없이, 더 높은 권한으로, 초대를 남겨 둔 채로, 남의 이름으로는 참여할 수 없다.
    await assertFails(getDoc(fridge(reader)))
    await assertFails(join(stranger, 9))
    await assertFails(join(stranger, 1, { role: 'edit' }))
    await assertFails(join(stranger, 1, {}, false))
    await assertFails(join(stranger, 1, { email: owner.email }))
    await assertFails(join(stranger, 1, { owner: editor.uid }))
    await assertFails(join(stranger, 1, {}, true, reader.uid))
    await assertFails(join(owner, 1))
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'invites', code(4)), {
        owner: owner.uid,
        ownerEmail: owner.email,
        role: 'read',
        expires: Timestamp.fromMillis(Date.now() - 1000),
      }),
    )
    await assertFails(join(stranger, 4))
    await assertSucceeds(join(reader, 1))
    await assertSucceeds(join(editor, 2, { role: 'edit' }))
    await assertFails(join(stranger, 1))

    // 보기 권한은 읽기만, 편집 권한은 쓰기까지. 다른 사람은 모두 거부한다.
    const all = (who: typeof owner) => getDocs(collection(who.db, 'users', owner.uid, 'fridge'))
    await assertSucceeds(all(reader))
    await assertFails(setDoc(fridge(reader), milk))
    await assertFails(deleteDoc(fridge(reader)))
    await assertSucceeds(all(editor))
    await assertSucceeds(updateDoc(fridge(editor), { amountMilli: 2000 }))
    await assertFails(updateDoc(fridge(editor), { amountMilli: 0 }))
    await assertFails(all(stranger))
    await assertFails(setDoc(fridge(stranger), milk))
    await assertFails(getDocs(collection(owner.db, 'users', editor.uid, 'fridge')))
    await assertFails(getDocs(collection(reader.db, 'users', editor.uid, 'fridge')))

    // 권한 변경과 내보내기는 초대한 사람만 한다. 참여한 사람은 나가기만 할 수 있다.
    const member = (who: typeof owner, target: typeof owner) => doc(who.db, 'memberships', target.uid)
    await assertFails(updateDoc(member(reader, reader), { role: 'edit' }))
    await assertFails(updateDoc(member(editor, reader), { role: 'edit' }))
    await assertFails(updateDoc(member(owner, reader), { role: 'admin' }))
    await assertFails(updateDoc(member(owner, reader), { owner: stranger.uid }))
    await assertFails(getDoc(member(stranger, reader)))
    await assertFails(deleteDoc(member(editor, reader)))
    await assertSucceeds(updateDoc(member(owner, reader), { role: 'edit' }))
    await assertSucceeds(setDoc(fridge(reader), milk))
    await assertSucceeds(deleteDoc(member(reader, reader)))
    await assertFails(all(reader))
    await assertSucceeds(deleteDoc(member(owner, editor)))
    await assertFails(setDoc(fridge(editor), milk))
    await assertSucceeds(getDocs(query(collection(owner.db, 'memberships'), where('owner', '==', owner.uid))))
  } finally {
    await env.cleanup()
  }
})
