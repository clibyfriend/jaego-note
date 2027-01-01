import { expect, test, type Page } from '@playwright/test'
import { seedSamples } from './helpers'
import { pathToFileURL } from 'node:url'

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
/** 실제 마이크 대신 정해 둔 문장을 돌려주는 음성인식을 넣는다. */
async function mockSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeSpeech {
      lang = ''
      onresult?: (event: unknown) => void
      onerror?: (event: unknown) => void
      onend?: () => void
      start() {
        Object.assign(window, { speech: this })
      }
      stop() {
        this.onend?.()
      }
      abort() {
        Object.assign(window, { aborted: true })
      }
    }
    Object.assign(window, { SpeechRecognition: FakeSpeech, webkitSpeechRecognition: FakeSpeech })
  })
}
type Results = [text: string, isFinal: boolean][]
const hear = (page: Page, results: Results, end = true) =>
  page.evaluate(
    ([list, finish]) => {
      const { speech } = window as unknown as {
        speech: { onresult(e: unknown): void; onend(): void }
      }
      speech.onresult({
        results: list.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })),
      })
      if (finish) speech.onend()
    },
    [results, end] as const,
  )
const say = async (page: Page, text: string) => {
  await click(page, '음성으로 추가·수정')
  await hear(page, [[text, true]])
}
const result = (page: Page) => page.getByRole('region', { name: '바뀔 내용' })

test('음성으로 다섯 가지 동작을 확인한 뒤 적용', async ({ page }) => {
  await mockSpeech(page)
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'))
  await seedSamples(page)
  await page.goto('/')
  const card = (name: string) => page.getByRole('article', { name, exact: true })

  await click(page, '음성으로 추가·수정')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('듣고 있어요')
  await hear(
    page,
    [
      ['우유', false],
      [' 200ml', false],
    ],
    false,
  )
  await expect(dialog.getByRole('status')).toContainText('우유 200ml')
  await hear(page, [
    ['우유 200', true],
    ['우유 200ml 남았어', true],
  ])
  await expect(result(page)).toContainText('남은 양 400 ml → 200 ml')
  await expect(card('우유')).toContainText('남은 양 400 ml')
  await click(page, '적용')
  await expect(card('우유')).toContainText('남은 양 200 ml')

  await say(page, '달걀 두 개 썼어')
  await expect(result(page)).toContainText('남은 양 7 개 → 5 개')
  await click(page, '적용')
  await expect(card('달걀')).toContainText('남은 양 5 개')

  await say(page, '양파 세 개 추가, 실온')
  await expect(result(page)).toContainText('팬트리 · 3 개 · 날짜 없음')
  await click(page, '적용')
  await expect(card('양파')).toContainText('팬트리')
  await expect(card('양파')).toContainText('#야채')

  await say(page, '우유 소비기한 1월 5일')
  await expect(result(page)).toContainText('소비기한 2027.01.05')
  await click(page, '적용')
  await expect(card('우유')).toContainText('D-9')

  await say(page, '딸기 버렸어')
  await expect(result(page)).toContainText('폐기로 기록')
  await click(page, '적용')
  await expect(card('딸기')).toHaveCount(0)
  await say(page, '식빵 다 먹었어')
  await click(page, '적용')
  await page.reload()
  await expect(card('우유')).toContainText('2027.01.05')
  await expect(card('식빵')).toHaveCount(0)
  await click(page, '소비 기록')
  await expect(page.getByRole('article').first()).toContainText('식빵 소비 완료')
  await expect(page.getByRole('article').last()).toContainText('딸기 폐기')
  await click(page, 'AI 메뉴 추천')
  await expect(page.getByRole('button', { name: '음성으로 추가·수정' })).toHaveCount(0)
})

test('잘못 들은 말을 고치고 여러 물품 중에서 고르기', async ({ page }) => {
  await mockSpeech(page)
  await seedSamples(page)
  await page.goto('/')
  const apply = page.getByRole('button', { name: '적용', exact: true })
  await say(page, '당귤 한 개 썼어')
  await expect(page.getByRole('alert')).toContainText('찾지 못했어요')
  await expect(apply).toBeDisabled()
  await page.getByLabel('알아들은 내용').fill('당근 한 개 썼어')
  await page.getByLabel('알아들은 내용').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await apply.click()
  await expect(page.getByRole('article', { name: '당근' })).toContainText('남은 양 1 개')

  await say(page, '당근 한 개 추가')
  await expect(result(page)).toContainText('같은 이름의 물품이 있어요')
  await apply.click()
  await say(page, '당근 다 먹었어')
  await expect(apply).toBeDisabled()
  await page.locator('.voice-choices button').filter({ hasText: '20' }).click()
  await apply.click()
  await expect(page.getByRole('article', { name: '당근' })).toHaveCount(1)
  await expect(page.getByRole('article', { name: '당근' })).not.toContainText('D-')
})

test('물품 추가 화면에서 음성으로 추가', async ({ page }) => {
  await mockSpeech(page)
  await seedSamples(page)
  await page.goto('/')
  await click(page, '달걀 수정')
  await expect(page.getByRole('button', { name: '음성으로 추가', exact: true })).toHaveCount(0)
  await click(page, '닫기')
  await click(page, '물품 추가')
  await click(page, '음성으로 추가')
  await expect(page.getByRole('dialog', { name: '음성으로 추가' })).toContainText('듣고 있어요')
  await hear(page, [['만두 두 봉지 냉동실에', true]])
  await expect(result(page)).toContainText('만두 새로 추가')
  await expect(result(page)).toContainText('냉동 · 2 봉 · 날짜 없음')
  await click(page, '적용')
  await expect(page.getByRole('article', { name: '만두' })).toContainText('남은 양 2 봉')
  await expect(page.getByRole('article')).toHaveCount(13)
})

test('듣기 시작과 끝에만 알림음 내기', async ({ page }) => {
  await mockSpeech(page)
  await page.addInitScript(() => {
    const tones: number[] = []
    Object.assign(window, { tones })
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when) {
      tones.push(this.frequency.value)
      start.call(this, when)
    }
  })
  const tones = () => page.evaluate(() => (window as unknown as { tones: number[] }).tones)
  const fire = (event: 'onstart' | 'onend') =>
    page.evaluate((name) => {
      ;(window as unknown as { speech: Record<string, () => void> }).speech[name]()
    }, event)
  await seedSamples(page)
  await page.goto('/')
  await click(page, '음성으로 추가·수정')
  expect(await tones()).toEqual([])
  await fire('onstart')
  expect(await tones()).toEqual([1319])
  await fire('onend')
  expect(await tones()).toEqual([1319, 880])

  await click(page, '다시 말하기')
  await fire('onend')
  expect(await tones()).toHaveLength(2)
  await click(page, '다시 말하기')
  await fire('onstart')
  await click(page, '취소')
  expect(await tones()).toEqual([1319, 880, 1319])
})

test('마이크 권한 안내, 취소와 지원하지 않는 환경', async ({ page, browser }) => {
  await mockSpeech(page)
  await page.setViewportSize({ width: 320, height: 700 })
  await seedSamples(page)
  await page.goto('/')
  await click(page, '음성으로 추가·수정')
  await page.evaluate(() => {
    const { speech } = window as unknown as { speech: { onerror(e: unknown): void; onend(): void } }
    speech.onerror({ error: 'not-allowed' })
    speech.onend()
  })
  await expect(page.getByRole('alert')).toContainText('마이크 권한')
  expect(await page.locator('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toEqual(0)
  await click(page, '다시 말하기')
  await expect(page.getByRole('dialog')).toContainText('듣고 있어요')
  await page.evaluate(() => Object.assign(window, { aborted: false }))
  await click(page, '취소')
  expect(await page.evaluate(() => (window as unknown as { aborted: boolean }).aborted)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)

  await page.goto(pathToFileURL('dist/FridgeNote.html').href)
  await expect(page.getByRole('button', { name: '물품 추가' })).toBeVisible()
  await expect(page.getByRole('button', { name: '음성으로 추가·수정' })).toHaveCount(0)
  const plain = await browser.newPage()
  await plain.addInitScript(() =>
    Object.assign(window, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined }),
  )
  await plain.goto('/')
  await expect(plain.getByRole('button', { name: '물품 추가' })).toBeVisible()
  await expect(plain.getByRole('button', { name: '음성으로 추가·수정' })).toHaveCount(0)
  await plain.close()
})

test('비슷한 이름은 새 물품으로 먼저 권하고 보관 장소를 직접 고르기', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await mockSpeech(page)
  await page.addInitScript(() => {
    if (localStorage.getItem('fridge-note.v1')) return
    const items = [{ id: 'k', name: '김치', space: '냉장', amount: 1, unit: '통' }]
    localStorage.setItem('fridge-note.v1', JSON.stringify({ title: '목록', warning: 3, items, history: [] }))
  })
  await page.goto('/')
  const apply = page.getByRole('button', { name: '적용', exact: true })
  const places = page.getByRole('group', { name: '보관 장소' })
  await say(page, '김 네개')
  await expect(result(page)).toContainText('김 새로 추가')
  await expect(places.getByRole('button', { name: '팬트리' })).toHaveAttribute('aria-pressed', 'true')
  await places.getByRole('button', { name: '생활용품' }).click()
  await expect(result(page)).toContainText('생활용품 · 4 개')
  await places.getByRole('button', { name: '냉동' }).click()
  expect(await page.locator('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await apply.click()
  await expect(page.getByRole('article', { name: '김', exact: true })).toContainText('냉동')
  await expect(page.getByRole('article', { name: '김치' })).toContainText('1 통')

  await say(page, '치 두 통 먹었어')
  await expect(apply).toBeDisabled()
  await page.locator('.voice-choices button').filter({ hasText: '김치' }).click()
  await expect(result(page)).toContainText('소비 완료')
})

test('다르게 들린 후보로 바꾸기', async ({ page }) => {
  await mockSpeech(page)
  await seedSamples(page)
  await page.goto('/')
  const hearOptions = (options: string[]) =>
    page.evaluate((list) => {
      const { speech } = window as unknown as { speech: { onresult(e: unknown): void; onend(): void } }
      const final = Object.assign(
        list.map((transcript) => ({ transcript })),
        { isFinal: true },
      )
      speech.onresult({ results: [final] })
      speech.onend()
    }, options)
  await click(page, '음성으로 추가·수정')
  await hearOptions(['당귤 한 개 썼어', '당근 한 개 썼어'])
  await expect(result(page)).toContainText('당근')
  await click(page, '다시 말하기')
  await hearOptions(['사과 한 개 썼어', '당근 한 개 썼어'])
  await expect(result(page)).toContainText('사과')
  await click(page, '당근 한 개 썼어')
  await expect(result(page)).toContainText('당근')
  await expect(page.getByLabel('알아들은 내용')).toHaveValue('당근 한 개 썼어')
})

test('음성으로 태그를 바꾸고 태그를 정해 추가하기', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await mockSpeech(page)
  await page.addInitScript(() => {
    if (localStorage.getItem('fridge-note.v1')) return
    const items = [{ id: 'k', name: '들기름', space: '냉장', amount: 1, unit: '병' }]
    localStorage.setItem('fridge-note.v1', JSON.stringify({ title: '목록', warning: 3, items, history: [] }))
  })
  await page.goto('/')
  const card = (name: string) => page.getByRole('article', { name, exact: true })
  await say(page, '들기름 태그 소스로 변경')
  await expect(result(page)).toContainText('태그 없음 → #소스')
  await expect(result(page)).not.toContainText('처음 쓰는 태그')
  await click(page, '적용')
  await expect(card('들기름')).toContainText('#소스')
  await expect(card('들기름')).toContainText('1 병')

  await say(page, '참기름 두 병 추가, 태그 명절 선물')
  await expect(result(page)).toContainText('처음 쓰는 태그예요: #명절 선물')
  await page.getByRole('group', { name: '보관 장소' }).getByRole('button', { name: '팬트리' }).click()
  await expect(result(page)).toContainText('#명절 선물')
  expect(await page.locator('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await click(page, '적용')
  await page.reload()
  await expect(card('참기름')).toContainText('#명절 선물')
  await expect(card('들기름')).toContainText('#소스')
})
