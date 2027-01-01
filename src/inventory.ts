export const spaces = ['냉장', '냉동', '실온', '생활용품'] as const
/** 화면 위쪽의 큰 분류. 저장하지 않고 보관 장소에서 정한다. */
export const categories = { 냉장고: ['냉장', '냉동'], 팬트리: ['실온'], 생활용품: ['생활용품'] } as const
export type Category = keyof typeof categories
export const inCategory = (space: Space, category: Category) =>
  (categories[category] as readonly Space[]).includes(space)
/** 저장값 "실온"은 예전 데이터와 맞추려고 그대로 두고 화면에서만 팬트리라고 부른다. */
export const spaceLabel = (space: Space) => (space === '실온' ? '팬트리' : space)
export const householdIcons: [RegExp, string][] = [
  [/휴지|화장지|키친\s?타[올월]|티슈/, '🧻'],
  [/세제|섬유\s?유연제|샴푸|린스|바디\s?워시|락스/, '🧴'],
  [/비누/, '🧼'],
  [/칫솔|치약/, '🪥'],
  [/수세미/, '🧽'],
  [/건전지|배터리/, '🔋'],
  [/전구/, '💡'],
  [/마스크/, '😷'],
  [/쓰레기\s?봉투|종량제|지퍼백|위생백|위생\s?장갑|고무\s?장갑|호일|면봉|기저귀|생리대/, '🧺'],
]
export const isHousehold = (name: string) => householdIcons.some(([pattern]) => pattern.test(name))
export const units = ['개', 'g', 'kg', 'ml', 'L', '팩', '병', '봉', '장', '통', '모', '롤', '%'] as const
export type Space = (typeof spaces)[number]
export type Unit = (typeof units)[number]
export type Item = {
  id: string
  name: string
  space: Space
  amount: number
  /** 예전 버전 데이터에만 남아 있는 전체 용량. 화면과 계산에는 쓰지 않는다. */
  total?: number
  unit: Unit
  /** 한 통에 든 양. `unit`과 같은 단위이며 무게·부피 단위에서만 쓴다. */
  packSize?: number
  /** 소금처럼 양을 세지 않는 물품이면 true. `amount`는 1, `unit`은 '개'로 두고 화면과 계산에 쓰지 않는다. */
  uncounted?: boolean
  tags?: string[]
  favorite?: boolean
  /** 예전에 처음 열면 넣어 두던 예시 물품. 새로 만들지 않는다. */
  sample?: boolean
} & (
  | { expiry: string; purchaseDate?: never; purchaseYear?: never }
  | { purchaseDate: string; expiry?: never; purchaseYear?: never }
  /** 구매일을 도입하기 전에 연도만 등록한 물품. 새로 만들지는 않는다. */
  | { purchaseYear: number; expiry?: never; purchaseDate?: never }
  | { expiry?: never; purchaseDate?: never; purchaseYear?: never }
)
export type RecordItem = Item & { event: '소비 완료' | '폐기'; date: string }
/** 한 물품의 하루 집계. 구매·소비·폐기한 양을 물품의 단위로 더한다. */
export type Usage = {
  id: string
  item: string
  name: string
  unit: Unit
  date: string
  used: number
  wasted: number
  bought: number
  sample?: boolean
}
/** 이름마다 하나씩 두는 최소 유지 수량. 물품을 모두 써도 남는다. ID는 `nameKey`다. */
export type Minimum = {
  id: string
  name: string
  amount: number
  unit: Unit
}
export type Inventory = {
  title: string
  warning: number
  items: Item[]
  /** 소비 완료하거나 폐기한 물품. 기록을 없앴던 기간의 목록과 백업에는 없다. */
  history?: RecordItem[]
  customTags?: string[]
  usage?: Usage[]
  minimums?: Minimum[]
}
/** 같은 물품인지 비교할 이름. 공백과 대소문자, 흔히 섞어 쓰는 말의 차이를 없앤다. */
export const nameKey = (name: string) =>
  name
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s/g, '')
    .replaceAll('계란', '달걀')
    .replaceAll('쇠고기', '소고기')
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)
const tagRules: [string, RegExp][] = [
  ['소스', /소스|케[첩찹]|간장|고추장|된장|쌈장|드레싱|마요네즈|머스[터타]드/],
  ['육류', /닭|오리|쇠고기|소고기|돼지|삼겹|등심|안심|고기|베이컨|햄|소시지|한우/],
  ['생선', /연어|고등어|참치|생선|갈치|광어|명태|조기|대구|가자미|장어/],
  [
    '야채',
    /브로콜리|양파|대파|쪽파|상추|배추|호박|당근|깻잎|시금치|오이|청경채|양상추|야채|채소|피망|마늘|버섯|감자|토마토|파프리카/,
  ],
  ['과일', /사과|딸기|포도|수박|레몬|바나나|귤|망고|오렌지|키위|복숭아|블루베리/],
  ['유제품', /우유|치즈|버터|요거트|요구르트|생크림/],
  ['달걀·두부', /달걀|계란|메추리알|두부/],
  ['해산물', /새우|조개|문어|오징어|꽃게|홍합|바지락/],
  ['곡물·빵', /밥|쌀|빵|밀가루|국수|면$|파스타|오트밀/],
  ['간식', /아이스크림|과자|케이크|초콜릿/],
]
export const defaultTags = tagRules.map(([name]) => name)
export function tagsFor(item: Pick<Item, 'name' | 'tags'> & { space?: Space }) {
  if (item.tags) return item.tags
  if (item.space === '생활용품') return []
  const match = tagRules.find(([, pattern]) => pattern.test(item.name))
  return match ? [match[0]] : []
}
export function tagOptions(data: Inventory) {
  return Array.from(
    new Set([
      ...defaultTags,
      ...(data.customTags ?? []),
      ...[...data.items, ...(data.history ?? [])].flatMap(tagsFor),
    ]),
  )
}
export function rememberTags(data: Inventory, item: Item) {
  const added = tagsFor(item).filter((t) => !defaultTags.includes(t) && !data.customTags?.includes(t))
  return added.length ? { ...data, customTags: [...(data.customTags ?? []), ...added] } : data
}
export const appName = '우리집 재고 노트'
export const newId = () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
export const key = 'fridge-note.v1'
export const number = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 3 })
export const format = (date: string) => date.replaceAll('-', '.')
export const day = (offset = 0) => {
  const now = new Date()
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset))
    .toISOString()
    .slice(0, 10)
}
export const daysLeft = (expiry: string | undefined, today: string) =>
  expiry ? (Date.parse(expiry) - Date.parse(today)) / 86400000 : null
export function byExpiry(a: Item, b: Item) {
  if (a.expiry && b.expiry) return a.expiry.localeCompare(b.expiry)
  return Number(!!b.expiry) - Number(!!a.expiry)
}
export function status(days: number | null, warning: number) {
  if (days === null) return '기한 미등록'
  return days < 0 ? '기한 지남' : days <= warning ? '기한 임박' : '여유'
}
const unitSteps: Partial<Record<Unit, number>> = { g: 50, ml: 50, kg: 0.1, L: 0.1, '%': 10 }
export const increment = (item: Item) => unitSteps[item.unit] ?? 1
export const measured = (unit: Unit) => ['g', 'kg', 'ml', 'L'].includes(unit)
/** 뜯은 통을 반 통씩 줄일 수 있는 단위 */
export const halves = (unit: Unit) => ['통', '병', '팩', '봉'].includes(unit)
export const packOf = (item: Pick<Item, 'unit' | 'packSize'>) =>
  measured(item.unit) ? item.packSize : undefined
type Amount = Pick<Item, 'amount' | 'unit' | 'packSize' | 'uncounted'>
/** 수량 없이 등록하는 물품의 저장값. 이 필드를 모르는 구버전 화면에서는 1개로 보인다. */
export const noAmount = { amount: 1, unit: '개', uncounted: true } as const
/** "1통 + 200ml", "1통 반"처럼 풀어 쓴 양. 풀어 쓸 것이 없으면 undefined. */
export function friendlyAmount({ amount, unit, packSize }: Amount) {
  const pack = packOf({ unit, packSize })
  if (pack) {
    // 소수 오차를 피하려고 저장 정밀도인 1/1000 단위의 정수로 나눈다.
    const total = Math.round(amount * 1000)
    const size = Math.round(pack * 1000)
    const full = Math.floor(total / size)
    const rest = (total % size) / 1000
    if (!full) return `${number(amount)}${unit} / ${number(pack)}${unit}`
    return `${number(full)}통` + (rest ? ` + ${number(rest)}${unit}` : '')
  }
  if (measured(unit) || unit === '%' || amount % 1 !== 0.5) return undefined
  return amount < 1 ? `반 ${unit}` : `${number(Math.floor(amount))}${unit} 반`
}
export const amountText = (item: Amount, gap = '') =>
  item.uncounted ? '있음' : (friendlyAmount(item) ?? number(item.amount) + gap + item.unit)
export const maxAmount = (unit: Unit) => (unit === '%' ? 100 : 9999999)
export function dateLabel(item: Item) {
  if (item.expiry) return format(item.expiry)
  if (item.purchaseDate) return format(item.purchaseDate) + ' 구매'
  return item.purchaseYear ? item.purchaseYear + '년 구매' : ''
}
export function byPurchase(a: Item, b: Item) {
  const bought = (item: Item) => item.purchaseDate ?? String(item.purchaseYear ?? '9999')
  return bought(a).localeCompare(bought(b))
}
export const validDate = (s: unknown) =>
  typeof s === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s

const shortText = (value: unknown, max: number) =>
  typeof value === 'string' && !!value.trim() && value.length <= max
export const validUsage = (row: Usage) =>
  !!row &&
  shortText(row.id, 200) &&
  shortText(row.item, 150) &&
  shortText(row.name, 40) &&
  units.includes(row.unit) &&
  validDate(row.date) &&
  [row.used, row.wasted, row.bought].every(Number.isFinite) &&
  (row.sample === undefined || typeof row.sample === 'boolean')
const optional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value)
const isFlag = (value: unknown) => typeof value === 'boolean'
export const validMinimum = (row: Minimum) =>
  !!row &&
  shortText(row.name, 40) &&
  row.id === nameKey(row.name) &&
  units.includes(row.unit) &&
  Number.isFinite(row.amount) &&
  row.amount >= 0.001 &&
  row.amount <= maxAmount(row.unit)
const validList = <T extends { id: string }>(rows: unknown, valid: (row: T) => boolean) =>
  optional(
    rows,
    (list) =>
      Array.isArray(list) && list.every(valid) && new Set(list.map((row: T) => row.id)).size === list.length,
  )

/** 예전 버전의 목록과 백업에서 없앤 기능(장보기, 재고 점검)의 자료를 뺀다. */
function withoutRemoved(saved: Inventory): Inventory {
  const { shopping, lastAudit, ...data } = saved as Inventory &
    Record<'shopping' | 'lastAudit', unknown>
  return data
}
export function readBackup(text: string): Inventory {
  const data = JSON.parse(text)
  const validTags = (values: unknown) =>
    values === undefined ||
    (Array.isArray(values) &&
      values.every((t) => typeof t === 'string' && t.trim() && t.length <= 20) &&
      new Set(values).size === values.length)
  const ids = new Set<string>()
  const validItem = (item: Item) => {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id)) return false
    ids.add(item.id)
    return (
      typeof item.name === 'string' &&
      validTags(item.tags) &&
      item.name.trim().length > 0 &&
      item.name.length <= 40 &&
      spaces.includes(item.space) &&
      units.includes(item.unit) &&
      [item.expiry, item.purchaseDate, item.purchaseYear].filter((v) => v !== undefined).length <= 1 &&
      (item.purchaseDate === undefined || validDate(item.purchaseDate)) &&
      (item.expiry === undefined || validDate(item.expiry)) &&
      (item.purchaseYear === undefined ||
        (Number.isInteger(item.purchaseYear) &&
          item.purchaseYear >= 1900 &&
          item.purchaseYear <= new Date(Date.now() + 14 * 3600000).getUTCFullYear())) &&
      (item.total === undefined || Number.isFinite(item.total)) &&
      (item.packSize === undefined ||
        (Number.isFinite(item.packSize) && item.packSize >= 0.001 && item.packSize <= 9999999)) &&
      Number.isFinite(item.amount) &&
      item.amount >= 0.001 &&
      item.amount <= maxAmount(item.unit) &&
      optional(item.favorite, isFlag) &&
      optional(item.uncounted, isFlag) &&
      (item.sample === undefined || typeof item.sample === 'boolean')
    )
  }
  if (
    typeof data?.title !== 'string' ||
    !validTags(data.customTags) ||
    !data.title.trim() ||
    data.title.length > 18 ||
    ![1, 2, 3, 5, 7, 14].includes(data.warning) ||
    !Array.isArray(data.items) ||
    !data.items.every(validItem) ||
    !optional(
      data.history,
      (rows) =>
        Array.isArray(rows) &&
        rows.every((r: RecordItem) => validItem(r) && validDate(r.date) && ['소비 완료', '폐기'].includes(r.event)),
    ) ||
    !validList(data.usage, validUsage) ||
    !validList(data.minimums, validMinimum)
  )
    throw new Error('올바른 백업 파일이 아니에요.')
  return withoutRemoved(data)
}

export function download(data: Inventory) {
  const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = appName.replaceAll(' ', '-') + '-' + day() + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export function load(): Inventory {
  try {
    const saved = localStorage.getItem(key)
    if (saved) return withoutRemoved(JSON.parse(saved))
  } catch {
    /* Saving will present a warning if browser storage is unavailable. */
  }
  return { title: '우리집 재고', warning: 3, items: [] }
}
