import {
  defaultTags,
  isHousehold,
  maxAmount,
  nameKey as canonical,
  noAmount,
  packOf,
  tagsFor,
  validDate,
  type Item,
  type Space,
  type Unit,
} from './inventory'

type Dates = Pick<Item, 'expiry' | 'purchaseDate'>
export type VoiceAction =
  | { type: 'set'; amount: number; unit?: Unit }
  | { type: 'use'; amount: number; unit?: Unit; half?: boolean; event: '소비 완료' | '폐기' }
  | { type: 'finish'; event: '소비 완료' | '폐기' }
  | { type: 'date'; dates: Dates }
  /** `keep`이 false면 원래 태그를 모두 지우고 `add`만 남긴다. */
  | { type: 'tags'; keep: boolean; add: string[]; remove: string[] }
export type Addition = {
  type: 'add'
  item: Omit<Item, 'id' | 'expiry' | 'purchaseDate' | 'purchaseYear'>
  dates: Dates
  /** 말로 정한 태그. 없으면 이름과 보관 장소에 맞춰 자동으로 붙인다. */
  tags?: string[]
}
/** `past`와 `space`는 보관 장소를 말하지 않았을 때, `tags`는 이미 쓰는 태그를 알아들을 때 참고한다. */
export type VoiceHints = { past?: Item[]; space?: Space; tags?: string[] }
export type VoiceCommand =
  | { type: 'problem'; message: string }
  | Addition
  | {
      type: 'edit'
      action: VoiceAction
      candidates: Item[]
      /** 이름의 일부 글자만 겹치면 false. "김"과 "김치"처럼 다른 물품일 수 있어 사용자가 직접 고른다. */
      sure: boolean
      /** "김 네 개"처럼 동작을 말하지 않아 새 물품일 수도 있을 때의 추가 내용 */
      addition?: Addition
      /** 말한 이름과 똑같은 물품이 없어서 추가를 먼저 권할 때 true */
      preferAddition?: boolean
    }
export type VoiceChange =
  | { type: 'problem'; message: string }
  | { type: 'update'; item: Item; step: boolean; event?: '소비 완료' | '폐기' }
  | { type: 'finish'; item: Item; event: '소비 완료' | '폐기' }

const problem = (message: string) => ({ type: 'problem', message }) as const
const round = (value: number) => +value.toFixed(3)

// ---- 숫자와 단위 ----
const sinoDigits = '영일이삼사오육칠팔구'
const native: Record<string, number> = {
  하나: 1,
  한: 1,
  둘: 2,
  두: 2,
  셋: 3,
  세: 3,
  석: 3,
  넷: 4,
  네: 4,
  넉: 4,
  다섯: 5,
  여섯: 6,
  일곱: 7,
  여덟: 8,
  아홉: 9,
}
const tens: Record<string, number> = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50 }
const nativeWord = `(?:(?:${Object.keys(tens).join('|')})\\s?)?(?:${Object.keys(native).join('|')})|${Object.keys(tens).join('|')}`
const sinoWord = '[영일이삼사오육칠팔구십백천만]+(?:\\s?점\\s?[영일이삼사오육칠팔구]+)?'
const digits = '\\d[\\d,]*(?:\\.\\d+)?'
/** 단위 없이도 수량으로 읽을 수 있는 말. "두"나 "세"는 "두부", "세제" 때문에 단위가 있어야 한다. */
const bareWord = '(?:열|스물|서른)?(?:하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉)|열'
const unitWords: [Unit, string][] = [
  ['ml', '밀리리터|밀리|미리|씨씨|cc|ml|㎖'],
  ['kg', '킬로그램|킬로|키로그램|키로|kg'],
  ['L', '리터|l|ℓ'],
  ['g', '그램|g'],
  ['%', '퍼센트|프로|%'],
  ['팩', '팩'],
  ['병', '병'],
  ['봉', '봉지|봉투|봉'],
  ['장', '장'],
  ['통', '통'],
  ['모', '모'],
  ['롤', '롤'],
  ['개', '개|알|마리|조각|단|포기|송이|캔|덩이|줄|쪽'],
]
const particle = '(?:으로|로|를|을|가|이|만|쯤|정도|씩|밖에)?'
const wordEnd = '(?=$|\\s|남|먹|썼|추가|있|마셨|버렸|샀)'
const quantityPattern = new RegExp(
  `(?:(${digits})|(?<=^|\\s)(${nativeWord}|반|${sinoWord}))\\s*(${unitWords.map(([, w]) => w).join('|')})(\\s?반(?=\\s|$))?${particle}${wordEnd}` +
    `|(${digits})${particle}${wordEnd}|(?<=^|\\s)(${bareWord})${particle}${wordEnd}`,
  'gi',
)
const halfPattern = /(?<=^|\s)(?:절반|반)(?:을|만|이|으로)?(?:\s?정도)?(?=$|\s|남|먹|썼|마셨)/

function sinoNumber(text: string): number {
  const [whole, decimal] = text.replace(/\s/g, '').split('점')
  let total = 0
  let section = 0
  let digit = 0
  for (const char of whole) {
    const scale = { 십: 10, 백: 100, 천: 1000 }[char]
    if (scale) {
      section += (digit || 1) * scale
      digit = 0
    } else if (char === '만') {
      total += (section + digit || 1) * 10000
      section = digit = 0
    } else digit = sinoDigits.indexOf(char)
  }
  const fraction = decimal ? Number('0.' + [...decimal].map((c) => sinoDigits.indexOf(c)).join('')) : 0
  return total + section + digit + fraction
}
function wordNumber(text: string): number {
  const word = text.replace(/\s/g, '')
  if (word === '반') return 0.5
  const ten = Object.keys(tens).find((t) => word.startsWith(t))
  const rest = ten ? word.slice(ten.length) : word
  if (ten && !rest) return tens[ten]
  if (native[rest]) return (ten ? tens[ten] : 0) + native[rest]
  return sinoNumber(word)
}
export type Quantity = { amount: number; unit?: Unit }
export function takeQuantities(text: string) {
  const found: (Quantity & { start: number; end: number })[] = []
  const rest = text.replace(
    quantityPattern,
    (
      match: string,
      digit?: string,
      word?: string,
      unitWord?: string,
      half?: string,
      plain?: string,
      bare?: string,
      start = 0,
    ) => {
      const number = digit ?? plain
      const amount = number ? Number(number.replaceAll(',', '')) : wordNumber((word ?? bare)!)
      const unit =
        unitWord && unitWords.find(([, words]) => words.split('|').includes(unitWord.toLowerCase()))
      found.push({
        amount: round(amount + (half ? 0.5 : 0)),
        unit: unit ? unit[0] : undefined,
        start,
        end: start + match.length,
      })
      return ' '
    },
  )
  return { found, rest }
}

const countUnits: Unit[] = ['개', '팩', '병', '봉', '장', '통', '모', '롤']
/** 하나씩 세는 말. 단위가 다른 물품에도 개수로 적용한다. */
const pieces: Unit[] = ['개', '모', '롤']
const metric: Partial<Record<Unit, [string, number]>> = {
  g: ['무게', 1],
  kg: ['무게', 1000],
  ml: ['부피', 1],
  L: ['부피', 1000],
}
/** 말한 양을 물품의 단위로 바꾼다. 서로 바꿀 수 없는 단위면 null. */
function convert({ amount, unit }: Quantity, item: Item): number | null {
  const to = item.unit
  const pack = packOf(item)
  if (!unit || unit === to) return amount
  if (pieces.includes(unit) && countUnits.includes(to)) return amount
  if (pack && countUnits.includes(unit)) return round(amount * pack)
  const from = metric[unit]
  const target = metric[to]
  if (!from || !target || from[0] !== target[0]) return null
  return round((amount * from[1]) / target[1])
}

// ---- 날짜 ----
const iso = (y: number, m: number, d: number) =>
  [String(y).padStart(4, '0'), String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-')
function shift(today: string, amount: number, unit: string) {
  const date = new Date(today)
  if (unit === '년') date.setUTCFullYear(date.getUTCFullYear() + amount)
  else if (unit === '달' || unit === '개월') date.setUTCMonth(date.getUTCMonth() + amount)
  else date.setUTCDate(date.getUTCDate() + amount * (unit.startsWith('주') ? 7 : 1))
  return date.toISOString().slice(0, 10)
}
const relativeDays: Record<string, number> = {
  그저께: -2,
  그제: -2,
  엊그제: -2,
  어제: -1,
  오늘: 0,
  내일: 1,
  모레: 2,
  글피: 3,
}
/** 지난 지 얼마 안 된 날짜는 올해로, 그보다 오래된 월일은 내년으로 본다. */
const recentPastDays = 30
function nearestYear(today: string, month: number, day: number, past: boolean) {
  const year = Number(today.slice(0, 4))
  if (past) return iso(year, month, day) <= today ? year : year - 1
  return iso(year, month, day) >= shift(today, -recentPastDays, '일') ? year : year + 1
}
export function takeDate(source: string, today: string, past: boolean) {
  const text = source
    .replace(/하루(?=\s*(?:뒤|후|전|남))/, '1일')
    .replace(/이틀(?=\s*(?:뒤|후|전|남))/, '2일')
    .replace(/사흘(?=\s*(?:뒤|후|전|남))/, '3일')
    .replace(/일주일(?=\s*(?:뒤|후|전|남))/, '7일')
    .replace(/한\s?달(?=\s*(?:뒤|후|전|남))/, '1달')
    .replace(
      /(?<=^|\s)([일이삼사오육칠팔구십]+|유|시)월\s*([일이삼사오육칠팔구십]+)일/,
      (_, m: string, d: string) =>
        (m === '유' ? 6 : m === '시' ? 10 : sinoNumber(m)) + '월 ' + sinoNumber(d) + '일',
    )
  const thisYear = Number(today.slice(0, 4))
  const thisMonth = Number(today.slice(5, 7))
  let date: string | undefined
  const take = (pattern: RegExp, read: (groups: string[]) => string) => {
    if (date !== undefined) return
    const match = rest.match(pattern)
    if (!match) return
    date = read(match)
    rest = rest.replace(match[0], ' ')
  }
  const end = '(?:까지|에|로|으로)?'
  let rest = text
  take(new RegExp(`(\\d{4})[-./]\\s?(\\d{1,2})[-./]\\s?(\\d{1,2})${end}`), ([, y, m, d]) => iso(+y, +m, +d))
  take(
    new RegExp(`(?:(\\d{4}|\\d{2})년|(작년|올해|내년))\\s*(\\d{1,2})월\\s*(\\d{1,2})일${end}`),
    ([, y, word, m, d]) =>
      iso(y ? (+y < 100 ? 2000 : 0) + +y : thisYear + { 작년: -1, 올해: 0, 내년: 1 }[word]!, +m, +d),
  )
  take(new RegExp(`(이번|다음)\\s?달\\s*(\\d{1,2})일${end}`), ([, which, d]) => {
    const month = thisMonth + (which === '다음' ? 1 : 0)
    return iso(month > 12 ? thisYear + 1 : thisYear, month > 12 ? 1 : month, +d)
  })
  take(new RegExp(`(\\d{1,2})(?:월\\s*|/)(\\d{1,2})일?${end}`), ([, m, d]) =>
    iso(nearestYear(today, +m, +d, past), +m, +d),
  )
  take(new RegExp(`(\\d{1,3})\\s*(일|주일|주|개월|달|년)\\s*(뒤|후|전|남\\S*)${end}`), ([, n, unit, way]) =>
    shift(today, way === '전' ? -n : +n, unit),
  )
  take(new RegExp(`(?<=^|\\s)(${Object.keys(relativeDays).join('|')})${end}(?=\\s|$)`), ([, word]) =>
    shift(today, relativeDays[word], '일'),
  )
  return { date, rest }
}

// ---- 문장 해석 ----
const verbs =
  /(?<=^|\s)(?:다\s?)?(?:추가|등록|넣(?:었|어|음)|샀|사\s?(?:왔|놨|뒀)|사다\s?(?:놨|놓|뒀)|구매했|구입했|받았|생겼|들어왔|버렸|버려|버림|폐기|상했|상해|남(?:았|은|아|음)|먹(?:었|음|고)|썼|써|사용|마셨|마심|꺼냈|뺐|빼(?=줘|\s|$)|줄여|줄었|소비|완료|떨어졌|없|있(?:어|다|음|는)|변경|바꿔|바꾸|수정|고쳐|해\s?줘|해\s?주세요|했어|줘|지나|지났)\S*/g
const fillers =
  /(?<=^|\s)(?:다|모두|전부|하나도|새로|방금|아까|지금|이제|그냥|좀|음|어|안|유통\s?기한|소비\s?기한|기한|구매일|구입일|날짜|남은\s?양|까지)(?:은|는|이|을|를|도|에|까지)?(?=\s|$)/g
export const places: [Space, RegExp][] = [
  ['냉장', /(?<=^|\s)(?:냉장고|냉장실|냉장)(?:에다|에서|에|로|으로)?(?=\s|$)/],
  ['냉동', /(?<=^|\s)(?:냉동고|냉동실|냉동)(?:에다|에서|에|로|으로)?(?=\s|$)/],
  ['실온', /(?<=^|\s)(?:실온|상온|팬트리|펜트리)(?:에다|에서|에|로|으로)?(?=\s|$)/],
  ['생활용품', /(?<=^|\s)(?:생활\s?용품|소비품|소모품)(?:에다|에서|에|로|으로)?(?=\s|$)/],
]
const placePhrase = /(?<=^|\s)(?:냉장고|냉장실|냉동고|냉동실|실온|상온|팬트리|펜트리|생활\s?용품)(?:에서|에)(?=\s|$)/g
const usualPlaces: [Space, RegExp][] = [
  ['냉동', /만두|아이스크림|냉동|얼음/],
  [
    '실온',
    /라면|국수|파스타|스파게티|통조림|캔$|쌀$|밀가루|설탕|소금|식용유|시리얼|과자|즉석밥|햇반|커피|(?:^|\s|구운|조미|도시락)김$/,
  ],
]
/** 말하지 않은 보관 장소는 같은 이름을 두던 곳, 이름, 보고 있던 탭의 순서로 정한다. */
function guessSpace(name: string, { past = [], space }: VoiceHints): Space {
  const before = past.find((i) => canonical(i.name) === canonical(name))
  if (before) return before.space
  if (isHousehold(name)) return '생활용품'
  return space ?? usualPlaces.find(([, pattern]) => pattern.test(name))?.[0] ?? '냉장'
}
export const spaces = (text: string) => text.replace(/\s+/g, ' ').trim()

type Match = { items: Item[]; match: 'same' | 'word' | 'part' }
/** 이름이 같은 물품, 낱말이 같은 물품, 글자 일부가 겹치는 물품 순서로 찾는다. */
function findItems(spoken: string, items: Item[]): Match {
  const names = [spoken, spoken.replace(/(?:은|는|이|가|을|를|도|의)$/, '').trim()].filter(Boolean)
  for (const name of names) {
    const same = items.filter((i) => canonical(i.name) === canonical(name))
    if (same.length) return { items: same, match: 'same' }
  }
  for (const name of names) {
    const words = name.split(' ').map(canonical)
    const byWord = items.filter(
      (i) =>
        words.includes(canonical(i.name)) || i.name.split(' ').some((word) => canonical(word) === canonical(name)),
    )
    if (byWord.length) return { items: byWord, match: 'word' }
  }
  for (const name of names) {
    const partial = items.filter((i) => canonical(i.name).includes(canonical(name)))
    if (partial.length) return { items: partial, match: 'part' }
  }
  return { items: [], match: 'part' }
}

function readAction(
  text: string,
  quantity: Quantity | undefined,
  half: boolean,
  date: string | undefined,
): VoiceAction | string {
  const discard = /버렸|버려|버림|폐기|상했|상해/.test(text)
  const event = discard ? '폐기' : '소비 완료'
  const purchase = /구매일|구입일|샀|구매/.test(text)
  if (!discard && date && /기한|구매일|구입일|날짜|까지/.test(text))
    return { type: 'date', dates: purchase ? { purchaseDate: date } : { expiry: date } }
  if (/안\s?남|(?<!안\s?)없(?:어|다|음)|떨어졌/.test(text)) return { type: 'finish', event }
  const remains = /남(?:았|은|아|음)|있(?:어|다|음)|변경|바꿔|바꾸|수정|고쳐/.test(text)
  const consumed = discard || /먹(?:었|음|고)|썼|사용|마셨|마심|꺼냈|뺐|빼|줄여|줄었|소비/.test(text)
  if (quantity || half) {
    const amount = quantity?.amount ?? 0
    if (consumed && !remains) return { type: 'use', amount, unit: quantity?.unit, half, event }
    if (half) return '절반이 얼마인지 숫자로 말해 주세요. 예) 우유 200ml 남았어'
    return amount > 0 ? { type: 'set', amount, unit: quantity?.unit } : { type: 'finish', event }
  }
  if (discard || /(?:^|\s)(?:다|모두|전부)(?:\s|먹|썼|마셨|사용)|소비\s?완료/.test(text))
    return { type: 'finish', event }
  if (/기한|구매일|구입일|날짜/.test(text)) return '날짜를 함께 말해 주세요. 예) 우유 소비기한 1월 5일'
  if (remains || consumed) return '양을 함께 말해 주세요. 예) 달걀 두 개 썼어'
  return '어떻게 바꿀지 알아듣지 못했어요. 아래 예시처럼 말해 주세요.'
}

const nameFrom = (value: string) =>
  spaces(value.replace(halfPattern, ' ').replace(verbs, ' ').replace(fillers, ' '))
const boughtVerb = /샀|(?<=^|\s)사\s?(?:왔|놨|뒀)|사다\s?(?:놨|놓|뒀)/
const bought = new RegExp('구매|구입|' + boughtVerb.source)
const addingVerb = /추가|등록|넣(?:었|어|음)|구매했|구입했|받았|생겼|들어왔/

// ---- 태그 ----
const maxTagLength = 20
const tagWord = /(?<=^|\s)(?:해시\s?)?[태테]그(?:에다|으로|로|를|을|는|은|가|도|에|만)?(?=\s|$)/
/** 태그 이름이 끝나고 동작이나 날짜가 시작되는 곳 */
const tagStop =
  /(?<=^|\s)(?:(?:다|모두|전부|싹)\s)?(?:추가|등록|넣|붙여|붙이|달아|변경|바꿔|바꾸|수정(?!과)|고쳐|설정|지정|빼(?!빼)|삭제|지워|지우(?!개)|제거|없(?:음|이|애)|해제|샀|사\s?왔|구매|구입|했|해\s?(?:줘|주세요)|해(?=\s|$)|하(?:자|기|고)(?=\s|$)|줘|줄래|주세요|부탁|(?:소비|유통)\s?기한|\d{1,4}(?:년|월|일))\S*/g
const tagOnlyVerbs = /(?<=^|\s)(?:붙여|붙이|달아|설정|지정)\S*/g
const tagKey = (tag: string) => canonical(tag).replace(/[·#]/g, '')
/** 이미 쓰는 태그 중에서 찾는다. "빵"처럼 "곡물·빵"의 한쪽만 말해도 된다. */
export function knownTag(spoken: string, options: string[]) {
  const keys = [spoken, spoken.replace(/(?:으로|로|이랑|랑|하고|와|과|를|을|는|은|도|만)$/, '')]
    .map(tagKey)
    .filter(Boolean)
  return (
    options.find((option) => keys.includes(tagKey(option))) ??
    options.find((option) => option.split('·').some((part) => keys.includes(tagKey(part))))
  )
}
function readTags(phrase: string, options: string[]) {
  const words = phrase.split(' ').filter((word) => word && word !== '그리고')
  const tags: string[] = []
  let fresh: string[] = []
  const flush = () => {
    if (fresh.length) tags.push(fresh.join(' '))
    fresh = []
  }
  for (let i = 0; i < words.length; ) {
    const size = [3, 2, 1].find(
      (n) => i + n <= words.length && knownTag(words.slice(i, i + n).join(' '), options),
    )
    if (size) {
      flush()
      tags.push(knownTag(words.slice(i, i + size).join(' '), options)!)
      i += size
      continue
    }
    const word = words[i++]
    fresh.push(word.replace(/(?<=.)(?:으로|로)$|(?<=..)(?:이랑|랑|하고|와|를|을)$/, ''))
    if (/(?<=..)(?:랑|하고|와)$/.test(word)) flush()
  }
  flush()
  return Array.from(new Set(tags))
}
const findTagged = (name: string, items: Item[]) => findItems(name.replace(/(?:에다가?|에)$/, ''), items)

type TagPhrase = { isNew: boolean; name: string; phrase: string; tail: string }
/** "들기름 태그 소스로 변경", "들기름 소스 태그 추가"를 물품 이름, 태그 이름, 나머지로 나눈다. */
function splitTags(text: string, items: Item[], addOnly: boolean, options: string[]): TagPhrase | undefined {
  const found = tagWord.exec(text)
  // "스마트 태그"처럼 이름에 태그가 들어간 물품은 평소대로 해석한다.
  if (!found || items.some((i) => tagWord.test(i.name) && canonical(text).includes(canonical(i.name)))) return
  const before = spaces(text.slice(0, found.index))
  const after = spaces(text.slice(found.index + found[0].length))
  const isNew =
    addOnly ||
    addingVerb.test(before) ||
    boughtVerb.test(text) ||
    (addingVerb.test(after) && takeQuantities(before + ' ' + after).found.some((q) => q.unit))
  const stopsIn = (value: string) => [
    ...value.matchAll(tagStop),
    ...value.matchAll(quantityPattern),
    ...(isNew ? places.map(([, pattern]) => pattern.exec(value)).filter((stop) => stop !== null) : []),
  ]
  const cut = Math.min(after.length, ...stopsIn(after).map((stop) => stop.index))
  const phrase = spaces(after.slice(0, cut).replace(fillers, ' '))
  const tail = after.slice(cut)
  if (phrase) return { isNew, name: before, phrase, tail }

  const split = (at: number, value: string) => ({
    isNew,
    name: value.slice(0, at).trim(),
    phrase: value.slice(at).trim(),
    tail,
  })
  const ends = isNew ? stopsIn(before).map((stop) => stop.index + stop[0].length) : []
  if (ends.length) return split(Math.max(...ends), before)
  const name = isNew ? before : nameFrom(before.replace(placePhrase, ' '))
  const words = name.split(' ')
  const lengthOf = (count: number) => words.slice(0, count).join(' ').length
  if (!isNew)
    for (let count = words.length; count > 0; count--) {
      const { items: same, match } = findTagged(words.slice(0, count).join(' '), items)
      if (same.length && match === 'same') return split(lengthOf(count), name)
    }
  const known = words.findIndex((_, i) => i > 0 && knownTag(words.slice(i).join(' '), options))
  return split(lengthOf(known > 0 ? known : Math.max(1, words.length - 1)), name)
}
const missingTag = '태그 이름도 함께 말해 주세요. 예) 들기름 태그 소스로 변경'
const longTag = `태그 이름은 ${maxTagLength}자까지 쓸 수 있어요. 짧게 말해 주세요.`

function readTagEdit(
  { name: spoken, phrase, tail }: TagPhrase,
  items: Item[],
  today: string,
  options: string[],
): VoiceCommand {
  const name = nameFrom(spoken.replace(placePhrase, ' '))
  if (!name) return problem('물품 이름을 함께 말해 주세요.')
  const { items: candidates, match } = findTagged(name, items)
  const removing = /빼|삭제|지워|지우|제거|없|해제/.test(tail)
  const attaching = /추가|등록|넣|붙|달아/.test(tail)
  const leftover = spaces(tail.replace(tagStop, ' ').replace(fillers, ' '))
  const mixed =
    match !== 'same' && (takeQuantities(name).found.length > 0 || !!takeDate(name, today, false).date)
  if (leftover || mixed || (removing && attaching))
    return problem('태그는 양이나 날짜와 따로, 한 번에 한 가지씩 말해 주세요.')
  if (!phrase && !removing) return problem(missingTag)
  const swap =
    removing || attaching ? null : phrase.match(/^(.+?)(?:에서|를|\s말고|\s대신)\s(.+)$/)
  const tags = readTags(swap ? swap[2] : phrase, options)
  if (tags.some((tag) => tag.length > maxTagLength)) return problem(longTag)
  if (!candidates.length) return problem(`목록에서 ‘${name}’ 물품을 찾지 못했어요.`)
  return {
    type: 'edit',
    action: {
      type: 'tags',
      keep: attaching || !!swap || (removing && !!phrase),
      add: removing ? [] : tags,
      remove: swap ? readTags(swap[1], options) : removing ? tags : [],
    },
    candidates,
    sure: match !== 'part',
  }
}

const withoutAmount = /(?<=^|\s)(?:수량|개수|갯수)\s?없(?:이|음|는)(?=\s|$)/

function readAddition(
  text: string,
  source: string,
  quantity: Quantity | undefined,
  dates: Dates,
  hints: VoiceHints,
  tags?: string[],
): Addition | { type: 'problem'; message: string } {
  const rest = source.replace(withoutAmount, ' ')
  const place = places.find(([, pattern]) => pattern.test(rest))
  const name = nameFrom(place ? rest.replace(place[1], ' ') : rest).replace(/(?:을|를|은|는)$/, '')
  if (!name) return problem('추가할 물품 이름을 함께 말해 주세요.')
  if (name.length > 40) return problem('물품 이름이 너무 길어요. 짧게 말해 주세요.')
  const { amount, unit = '개' } = quantity ?? { amount: 1 }
  const past = hints.past?.find((item) => canonical(item.name) === canonical(name))
  const uncounted = !quantity && (rest !== source || !!past?.uncounted)
  if (!validAmount(amount, unit)) return problem('등록할 수 없는 양이에요. 다시 말해 주세요.')
  const space = place?.[0] ?? guessSpace(name, hints)
  return {
    type: 'add',
    item: { name, space, ...(uncounted ? noAmount : { amount, unit }), tags: tagsFor({ name, space, tags }) },
    ...(tags ? { tags } : {}),
    dates: /기한|까지/.test(text) || bought.test(text) ? dates : {},
  }
}

/** 음성인식이 "네 개"를 "내게", "세 개"를 "새 게"처럼 적는 경우를 바로잡는다. */
export const fixCounts = (text: string) =>
  text.replace(
    /(?<=\s)(한|두|세|새|네|내)\s?[개게](?=\s|$)/g,
    (_, count: string) => (({ 새: '세', 내: '네' })[count] ?? count) + ' 개',
  )

/** `addOnly`는 물품 추가 화면에서 연 경우다. "추가"라고 말하지 않아도 새 물품으로 읽는다. */
export function parseVoice(
  source: string,
  items: Item[],
  today: string,
  addOnly = false,
  hints: VoiceHints = {},
): VoiceCommand {
  const sentence = fixCounts(spaces(source.replace(/(?<!\d)[.,]|[.,](?!\d)|[!?~]/g, ' ')))
  if (!sentence) return problem('바꿀 내용을 말해 주세요.')
  if (/(?:^|\s)(?:안|못)\s?(?:먹|썼|쓴|버|마셨|사용|샀)|지\s?(?:않|마|말)/.test(sentence))
    return problem('"안 했다"는 말은 처리하지 않아요. 바뀐 내용만 말해 주세요.')
  const options = hints.tags ?? defaultTags
  const tagged = splitTags(sentence, items, addOnly, options)
  if (tagged && !tagged.isNew) return readTagEdit(tagged, items, today, options)
  const tags = tagged && readTags(tagged.phrase, options)
  if (tags && !tags.length) return problem(missingTag)
  if (tags?.some((tag) => tag.length > maxTagLength)) return problem(longTag)
  const text = tagged ? spaces(tagged.name + ' ' + tagged.tail.replace(tagOnlyVerbs, ' ')) : sentence
  const adding = addOnly || !!tagged || addingVerb.test(text) || boughtVerb.test(text)
  const past = bought.test(text) && !/기한/.test(text)
  const dated = takeDate(text, today, past)
  if (dated.date !== undefined && !validDate(dated.date)) return problem('없는 날짜예요. 다시 말해 주세요.')
  if (past && dated.date && dated.date > today) return problem('구매일은 오늘까지만 등록할 수 있어요.')
  const { found, rest } = takeQuantities(dated.rest)
  if (found.length > 1) return problem('한 번에 한 물품씩 말해 주세요.')
  const quantity = found[0]
  const half = !quantity && halfPattern.test(rest)
  const dates: Dates = !dated.date ? {} : past ? { purchaseDate: dated.date } : { expiry: dated.date }
  if (adding) return readAddition(text, rest, quantity, dates, hints, tags)

  const action = readAction(text, quantity, half, dated.date)
  if (typeof action === 'string') return problem(action)
  const name = nameFrom(rest.replace(placePhrase, ' '))
  if (!name) return problem('물품 이름을 함께 말해 주세요.')
  const { items: candidates, match } = findItems(name, items)
  const unclear = action.type === 'set' && !/남|변경|바꿔|바꾸|수정|고쳐/.test(text)
  const addition = unclear ? readAddition(text, rest, quantity, dates, hints) : undefined
  if (!candidates.length) return addition ?? problem(`목록에서 ‘${name}’ 물품을 찾지 못했어요.`)
  return {
    type: 'edit',
    action,
    candidates,
    sure: match !== 'part',
    ...(addition?.type === 'add' ? { addition, preferAddition: match !== 'same' } : {}),
  }
}

const validAmount = (amount: number, unit: Unit) => amount >= 0.001 && amount <= maxAmount(unit)

/** 고른 물품에 적용했을 때의 결과. 화면의 미리보기와 저장이 같은 값을 쓴다. */
export function resolveVoice(action: VoiceAction, item: Item): VoiceChange {
  if (action.type === 'finish') return { type: 'finish', item, event: action.event }
  if (action.type === 'date') {
    const { expiry, purchaseDate, purchaseYear, sample, ...rest } = item
    return { type: 'update', item: { ...rest, ...action.dates } as Item, step: false }
  }
  if (action.type === 'tags') {
    const before = tagsFor(item)
    const missing = action.remove.find((tag) => !before.includes(tag))
    if (missing) return problem(`‘${item.name}’에 ‘${missing}’ 태그가 없어요.`)
    const kept = action.keep ? before.filter((tag) => !action.remove.includes(tag)) : []
    const tags = Array.from(new Set([...kept, ...action.add]))
    if (tags.length === before.length && tags.every((tag) => before.includes(tag)))
      return problem(`‘${item.name}’의 태그는 이미 그렇게 되어 있어요.`)
    const { sample, ...rest } = item
    return { type: 'update', item: { ...rest, tags }, step: false }
  }
  if (action.type === 'use') {
    if (item.uncounted)
      return problem(`‘${item.name}’은(는) 수량 없이 등록한 물품이에요. 다 썼으면 "${item.name} 다 썼어"라고 말해 주세요.`)
    const used = action.half ? round(item.amount / 2) : convert(action, item)
    if (used === null) return problem(`‘${item.name}’의 단위는 ${item.unit}예요. 같은 단위로 말해 주세요.`)
    if (used <= 0) return problem('양을 다시 말해 주세요.')
    const amount = round(item.amount - used)
    if (amount <= 0) return { type: 'finish', item, event: action.event }
    return { type: 'update', item: { ...item, amount }, step: true, event: action.event }
  }
  const converted = item.uncounted ? null : convert(action, item)
  const unit = converted === null ? (action.unit ?? '개') : item.unit
  const amount = converted ?? action.amount
  if (!validAmount(amount, unit)) return problem('저장할 수 없는 양이에요. 다시 말해 주세요.')
  const { sample, packSize, uncounted, ...rest } = item
  const pack = unit === item.unit && packSize ? { packSize } : {}
  return { type: 'update', item: { ...rest, ...pack, amount, unit }, step: false }
}
