import { expect, test } from '@playwright/test'
import { defaultTags, type Item } from '../src/inventory'
import { parseVoice, resolveVoice } from '../src/voice'

const today = '2026-12-27'
const item = (name: string, amount: number, unit: Item['unit'], more = {}) =>
  ({ id: name, name, space: '냉장', amount, unit, expiry: '2026-12-30', ...more }) as Item
const items = [
  item('우유', 400, 'ml'),
  item('달걀', 7, '개'),
  item('두부', 2, '팩'),
  item('딸기', 250, 'g'),
  item('체다 치즈', 8, '장'),
  item('크림 치즈', 1, '통'),
  item('오이', 5, '개'),
  item('쌀', 10, 'kg'),
  item('포도', 2, '개'),
  item('냉동 새우', 300, 'g'),
  item('새우', 5, '개'),
  item('고추장', 60, '%'),
]
/** 문장을 해석해 적용한 결과를 한 줄로 요약한다. */
function run(text: string, addOnly = false) {
  const command = parseVoice(text, items, today, addOnly)
  if (command.type === 'problem') return '문제: ' + command.message
  if (command.type === 'add') {
    const { name, space, amount, unit } = command.item
    const { expiry, purchaseDate } = command.dates
    return ['추가', name, space, amount + unit, expiry, purchaseDate && purchaseDate + ' 구매']
      .filter(Boolean)
      .join(' ')
  }
  const names = command.candidates.map((i) => i.name).join(', ')
  if (command.preferAddition)
    return `추가 ${command.addition!.item.name} ${command.addition!.item.space} 또는 ${names}`
  if (command.candidates.length > 1 || !command.sure) return '선택: ' + names
  const change = resolveVoice(command.action, command.candidates[0])
  if (change.type === 'problem') return '문제: ' + change.message
  if (change.type === 'finish') return change.item.name + ' ' + change.event
  const { name, amount, unit, expiry, purchaseDate } = change.item
  if (command.action.type === 'date') return name + ' ' + (expiry ?? purchaseDate + ' 구매')
  return name + ' ' + amount + unit
}
const cases: Record<string, [string, string][]> = {
  '남은 양 변경': [
    ['우유 200ml 남았어', '우유 200ml'],
    ['우유 200 남았어', '우유 200ml'],
    ['우유가 이백 밀리리터 남았어요.', '우유 200ml'],
    ['우유 1리터 남았어', '우유 1000ml'],
    ['우유 일 점 오 리터 남았어', '우유 1500ml'],
    ['우유 한 팩 남았어', '우유 1팩'],
    ['달걀은 세 개 남았어', '달걀 3개'],
    ['계란 하나 남았어', '달걀 1개'],
    ['달걀 열두 개 있어', '달걀 12개'],
    ['두부 한 모 남았어', '두부 1팩'],
    ['두부 한 개 반 남았어', '두부 1.5팩'],
    ['체다치즈 5장으로 바꿔줘', '체다 치즈 5장'],
    ['쌀 500그램 남았어', '쌀 0.5kg'],
    ['포도 한 송이 남았어', '포도 1개'],
    ['고추장 30퍼센트 남았어', '고추장 30%'],
    ['달걀 0개 남았어', '달걀 소비 완료'],
  ],
  '쓴 만큼 빼기': [
    ['달걀 두 개 썼어', '달걀 5개'],
    ['달걀 두 개를 먹었어', '달걀 5개'],
    ['오늘 달걀 두 개 먹었어', '달걀 5개'],
    ['달걀 하나 먹었어', '달걀 6개'],
    ['오이 두 개 사용했어', '오이 3개'],
    ['우유 100밀리 마셨어', '우유 300ml'],
    ['딸기 절반 먹었어', '딸기 125g'],
    ['딸기 100g 버렸어', '딸기 150g'],
    ['달걀 7개 썼어', '달걀 소비 완료'],
    ['달걀 열 개 버렸어', '달걀 폐기'],
    ['냉동 새우 100g 썼어', '냉동 새우 200g'],
    ['새우 한 마리 먹었어', '새우 4개'],
  ],
  '소비 완료와 폐기': [
    ['두부 다 먹었어', '두부 소비 완료'],
    ['냉장고에 있는 두부 다 썼어요', '두부 소비 완료'],
    ['오이 모두 먹었어', '오이 소비 완료'],
    ['우유 다 떨어졌어', '우유 소비 완료'],
    ['우유 하나도 없어', '우유 소비 완료'],
    ['딸기 버렸어', '딸기 폐기'],
    ['딸기 상해서 버렸어', '딸기 폐기'],
    ['우유 소비기한 지나서 버렸어', '우유 폐기'],
  ],
  '물품 추가': [
    ['양파 세 개 추가, 실온', '추가 양파 실온 3개'],
    ['실온에 양파 세 개 추가해 줘', '추가 양파 실온 3개'],
    ['두유 두 병 샀어', '추가 두유 냉장 2병'],
    ['냉동실에 만두 두 봉지 넣었어', '추가 만두 냉동 2봉'],
    ['감자 추가', '추가 감자 냉장 1개'],
    ['한우 300그램 추가 유통기한 1월 5일', '추가 한우 냉장 300g 2027-01-05'],
    ['어제 참치 캔 세 개 샀어', '추가 참치 캔 실온 3개 2026-12-26 구매'],
    ['만두 세 개 추가', '추가 만두 냉동 3개'],
    ['백김치 한 통 추가', '추가 백김치 냉장 1통'],
    ['사이다 세 캔 샀어', '추가 사이다 냉장 3개'],
    ['구운 김 두 봉 등록해 줘', '추가 구운 김 실온 2봉'],
    ['식용유 한 통 추가 소비기한 내년 5월 3일', '추가 식용유 실온 1통 2027-05-03'],
    ['두유 두 병 사 왔어', '추가 두유 냉장 2병'],
    ['어제 두유 두 병 사다 놨어', '추가 두유 냉장 2병 2026-12-26 구매'],
    ['양파 세 개', '추가 양파 냉장 3개'],
    ['실온에 양파 세 개 있어', '추가 양파 실온 3개'],
    ['서울우유 1리터 추가', '추가 서울우유 냉장 1L'],
  ],
  '날짜 변경': [
    ['우유 소비기한 1월 5일', '우유 2027-01-05'],
    ['우유 유통기한을 일월 십오일로 바꿔줘', '우유 2027-01-15'],
    ['우유 유통기한 12월 25일', '우유 2026-12-25'],
    ['우유 유통기한 2027년 3월 1일', '우유 2027-03-01'],
    ['우유 유통기한 27년 3월 1일', '우유 2027-03-01'],
    ['우유 내일까지', '우유 2026-12-28'],
    ['우유 소비기한 3일 남았어', '우유 2026-12-30'],
    ['우유 유통기한 일주일 뒤', '우유 2027-01-03'],
    ['우유 유통기한 다음 달 5일', '우유 2027-01-05'],
    ['우유 구매일 12월 20일', '우유 2026-12-20 구매'],
    ['우유 구매일 1월 5일', '우유 2026-01-05 구매'],
    ['우유 구매일 어제', '우유 2026-12-26 구매'],
  ],
  '물품 고르기': [
    ['치즈 두 장 먹었어', '선택: 체다 치즈, 크림 치즈'],
    ['체다 두 장 먹었어', '체다 치즈 6장'],
    ['고추 두 개 먹었어', '선택: 고추장'],
    ['고추 네개', '추가 고추 냉장 또는 고추장'],
    ['치즈 두 장', '추가 치즈 냉장 또는 체다 치즈, 크림 치즈'],
    ['달걀 네개', '달걀 4개'],
    ['달걀 내게 남았어', '달걀 4개'],
    ['오이 새 개 남았어', '오이 3개'],
  ],
}
for (const [name, sentences] of Object.entries(cases))
  test('음성 문장 해석: ' + name, () => {
    for (const [text, expected] of sentences) expect.soft(run(text), text).toBe(expected)
  })
test('음성 문장 해석: 애매하거나 잘못된 말은 적용하지 않기', () => {
  const rejected: [string, RegExp][] = [
    ['', /말해 주세요/],
    ['우유', /알아듣지 못했어요/],
    ['우유 안 먹었어', /안 했다/],
    ['우유 버리지 마', /안 했다/],
    ['우유 남았어', /양을 함께/],
    ['우유 먹었어', /양을 함께/],
    ['우유 소비기한 바꿔줘', /날짜를 함께/],
    ['우유 유통기한 2월 30일', /없는 날짜/],
    ['우유 구매일 내일', /오늘까지만/],
    ['우유 두 개 썼어', /단위는 ml/],
    ['고추장 200퍼센트 남았어', /저장할 수 없는 양/],
    ['달걀 두 개 썼고 오이 세 개 썼어', /한 물품씩/],
    ['쌀국수 다 먹었어', /찾지 못했어요/],
    ['양파 세 개 남았어', /찾지 못했어요/],
    ['양파 세 개 먹었어', /찾지 못했어요/],
    ['다 먹었어', /물품 이름/],
    ['세 개 추가', /물품 이름/],
  ]
  for (const [text, message] of rejected) expect.soft(run(text), text).toMatch(message)
})
test('음성 문장 해석: 물품 추가 화면에서는 모두 새 물품으로 읽기', () => {
  const sentences: [string, string][] = [
    ['양파 세 개, 실온', '추가 양파 실온 3개'],
    ['참치캔 세 개 팬트리에', '추가 참치캔 실온 3개'],
    ['휴지 세 롤', '추가 휴지 생활용품 3롤'],
    ['고무줄 두 개, 생활용품', '추가 고무줄 생활용품 2개'],
    ['세제 두 통 팬트리에', '추가 세제 실온 2통'],
    ['우유 두 팩', '추가 우유 냉장 2팩'],
    ['감자', '추가 감자 냉장 1개'],
    ['만두 두 봉지 냉동실에', '추가 만두 냉동 2봉'],
    ['한우 300g 소비기한 1월 5일', '추가 한우 냉장 300g 2027-01-05'],
    ['두유 두 병 샀어', '추가 두유 냉장 2병'],
    ['양파 세 개 감자 두 개', '문제: 한 번에 한 물품씩 말해 주세요.'],
  ]
  for (const [text, expected] of sentences) expect.soft(run(text, true), text).toBe(expected)
})
test('음성 문장 해석: 태그 바꾸기', () => {
  const tagItems = [
    item('들기름', 1, '병'),
    item('참기름', 1, '병', { tags: ['육류', '선물'] }),
    item('체다 치즈', 8, '장'),
    item('계란빵', 2, '개', { tags: [] }),
  ]
  const tags = [...defaultTags, '선물']
  const read = (text: string, list = tagItems) => {
    const command = parseVoice(text, list, today, false, { tags })
    if (command.type === 'problem') return '문제: ' + command.message
    if (command.type === 'add')
      return `추가 ${command.item.name} ${command.item.amount}${command.item.unit} [${command.item.tags}]`
    if (!command.sure || command.candidates.length > 1) return '선택'
    const change = resolveVoice(command.action, command.candidates[0])
    if (change.type === 'problem') return '문제: ' + change.message
    return `${change.item.name} ${change.item.amount}${change.item.unit} [${change.item.tags}]`
  }
  const sentences: [string, string][] = [
    ['들기름 태그 소스로 변경', '들기름 1병 [소스]'],
    ['들 기름 태그를 소스로 바꿔 줘.', '들기름 1병 [소스]'],
    ['들기름의 태그는 소스', '들기름 1병 [소스]'],
    ['들기름 소스 태그로 변경해 주세요', '들기름 1병 [소스]'],
    ['들기름 소스로 태그 변경', '들기름 1병 [소스]'],
    ['들기름에 소스 태그 붙여줘', '들기름 1병 [소스]'],
    ['냉장고에 있는 들기름 태그 소스로 해줘', '들기름 1병 [소스]'],
    ['들기름 태그 아침 식사로 변경', '들기름 1병 [아침 식사]'],
    ['들기름 태그 소스랑 선물로 변경', '들기름 1병 [소스,선물]'],
    ['들기름 태그 해산물로 변경', '들기름 1병 [해산물]'],
    ['계란빵 태그 곡물 빵으로 변경', '계란빵 2개 [곡물·빵]'],
    ['계란빵 태그 빵으로 변경', '계란빵 2개 [곡물·빵]'],
    ['참기름 태그 소스로 변경', '참기름 1병 [소스]'],
    ['참기름 태그 소스 추가', '참기름 1병 [육류,선물,소스]'],
    ['참기름 태그 육류에서 소스로 바꿔줘', '참기름 1병 [선물,소스]'],
    ['참기름 육류 태그 빼줘', '참기름 1병 [선물]'],
    ['참기름 태그 다 지워줘', '참기름 1병 []'],
    ['체다 치즈 태그 삭제', '체다 치즈 8장 []'],
    ['들기름 한 병 추가, 태그 소스', '추가 들기름 1병 [소스]'],
    ['들기름 두 병 샀어 소스 태그', '추가 들기름 2병 [소스]'],
    ['들기름 태그 소스로 두 병 추가', '추가 들기름 2병 [소스]'],
  ]
  for (const [text, expected] of sentences) expect.soft(read(text), text).toBe(expected)
  const rejected: [string, RegExp][] = [
    ['들기름 태그 변경', /태그 이름/],
    ['태그 소스로 변경', /물품 이름/],
    ['식초 태그 소스로 변경', /찾지 못했어요/],
    ['들기름 소스 태그 빼줘', /태그가 없어요/],
    ['참기름 태그 육류 추가', /이미/],
    ['들기름 두 병 남았어 태그 소스', /따로/],
    ['들기름 태그 소스로 두 병 남았어', /따로/],
    ['참기름 태그 육류 빼고 소스 추가', /따로/],
    ['들기름 태그 ' + '가나다라마'.repeat(5), /20자/],
    ['들기름 한 병 추가 태그', /태그 이름/],
  ]
  for (const [text, message] of rejected) expect.soft(read(text), text).toMatch(message)
  expect(read('스마트 태그 두 개 썼어', [item('스마트 태그', 5, '개', { tags: [] })])).toBe('스마트 태그 3개 []')
  const spoken = parseVoice('들기름 한 병, 태그 소스', [], today, true)
  expect(spoken).toMatchObject({ type: 'add', item: { name: '들기름', amount: 1, unit: '병', tags: ['소스'] } })
})
test('음성 문장 해석: 말하지 않은 보관 장소 정하기', () => {
  const place = (text: string, hints = {}) => {
    const command = parseVoice(text, [], today, true, hints)
    return command.type === 'add' ? command.item.space : command
  }
  const past = [item('김', 1, '봉', { space: '냉동' })]
  expect(place('김 네개')).toBe('실온')
  expect(place('김 네개', { past })).toBe('냉동')
  expect(place('김 네개 팬트리', { past })).toBe('실온')
  expect(place('김치 네개')).toBe('냉장')
  expect(place('잼 한 병', { space: '실온' })).toBe('실온')
  expect(place('휴지 세 개', { space: '냉장' })).toBe('생활용품')
})
