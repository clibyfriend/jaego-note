import {
  day,
  halves,
  maxAmount,
  measured,
  nameKey,
  newId,
  packOf,
  rememberTags,
  tagsFor,
  type Inventory,
  type Item,
  type RecordItem,
  type Unit,
} from './inventory'
import { logUsage } from './usage'

export type Amount = Pick<Item, 'amount' | 'unit' | 'packSize' | 'uncounted'>
const round = (value: number) => +value.toFixed(3)
const metric: Partial<Record<Unit, [kind: string, scale: number]>> = {
  g: ['무게', 1],
  kg: ['무게', 1000],
  ml: ['부피', 1],
  L: ['부피', 1000],
}
/** 같은 종류의 무게나 부피면 바꾼 값, 아니면 null. */
export function convertMetric(amount: number, from: Unit, to: Unit) {
  if (from === to) return round(amount)
  const [a, b] = [metric[from], metric[to]]
  return a && b && a[0] === b[0] ? round((amount * a[1]) / b[1]) : null
}
/** 확실하게 바꿀 수 있는 양만 바꾼다. 통은 한 통 용량을 알 때만 무게·부피와 바꾼다. 수량이 없는 물품은 더하지 않는다. */
export function convertAmount(from: Amount, to: Pick<Item, 'unit' | 'packSize' | 'uncounted'>): number | null {
  if (from.uncounted || to.uncounted) return null
  const direct = convertMetric(from.amount, from.unit, to.unit)
  if (direct !== null) return direct
  const target = packOf(to)
  if (target && halves(from.unit)) return round(from.amount * target)
  const source = packOf(from)
  return source && halves(to.unit) ? round(from.amount / source) : null
}

export const sameItems = <T extends { name: string }>(items: T[], name: string) => {
  const key = nameKey(name)
  return items.filter((item) => nameKey(item.name) === key)
}
/** 목록이나 소비 기록에서 찾은 같은 이름의 물품. 단위, 보관 장소, 태그를 참고할 때 쓴다. */
export const lastItem = (data: Inventory, name: string): Item | undefined =>
  sameItems(data.items, name)[0] ?? sameItems(data.history ?? [], name)[0]

type Dates = Pick<Item, 'expiry' | 'purchaseDate' | 'purchaseYear'>
export const datesOf = ({ expiry, purchaseDate, purchaseYear }: Dates) =>
  ({
    ...(expiry ? { expiry } : {}),
    ...(purchaseDate ? { purchaseDate } : {}),
    ...(purchaseYear ? { purchaseYear } : {}),
  }) as Dates
const dateKey = (item: Dates) => JSON.stringify(datesOf(item))
export const sameDates = (a: Dates, b: Dates) => dateKey(a) === dateKey(b)

/** 등록하기 전의 물품 한 줄. `target`이 있으면 새로 만들지 않고 그 물품에 양을 더한다. */
export type Draft = {
  item: Item
  target?: string
  /** 날짜가 다른 물품과 합칠 때 새로 입력한 날짜로 바꾸면 true */
  newDates?: boolean
}
/** 기존 물품에 더할 양. 단위를 바꿀 수 없거나 최대값을 넘으면 null. */
export function mergeAmount(item: Item, target: Item) {
  const added = convertAmount(item, target)
  return added !== null && added >= 0.001 && target.amount + added <= maxAmount(target.unit) ? added : null
}

/** 여러 물품을 한 번에 등록하고 등록한 만큼을 구매로 집계한다. */
export function register(data: Inventory, drafts: Draft[]): Inventory {
  let next = data
  const created: Item[] = []
  for (const { item, target: id, newDates } of drafts) {
    const target = id ? next.items.find((i) => i.id === id) : undefined
    const added = target && mergeAmount(item, target)
    if (target && added) {
      const { expiry, purchaseDate, purchaseYear, ...rest } = target
      const merged = {
        ...rest,
        ...datesOf(newDates ? item : target),
        amount: round(target.amount + added),
      } as Item
      next = logUsage(next, target, { bought: added })
      next = { ...next, items: next.items.map((i) => (i.id === target.id ? merged : i)) }
    } else {
      created.push(item)
      next = rememberTags(logUsage(next, item, { bought: item.amount }), item)
    }
  }
  return { ...next, items: [...created, ...next.items] }
}

/** 물품을 소비 완료나 폐기 기록으로 옮기고 남은 양을 모두 집계한다. */
export function finishItem(data: Inventory, item: Item, event: RecordItem['event'], date = day()): Inventory {
  const base = logUsage(data, item, { [event === '폐기' ? 'wasted' : 'used']: item.amount }, date)
  return {
    ...base,
    items: data.items.filter((i) => i.id !== item.id),
    history: [{ ...item, event, date }, ...(data.history ?? []).filter((i) => i.id !== item.id)],
  }
}
/** 잘못 등록한 물품을 기록 없이 지운다. 오늘 등록했다면 구매 집계에서도 뺀다. */
export function removeItem(data: Inventory, item: Item): Inventory {
  const base = logUsage(data, item, { bought: -item.amount })
  return { ...base, items: data.items.filter((i) => i.id !== item.id) }
}

/** 새로 산 한 통의 양. 용량을 모르는 무게·부피 물품은 남은 양을 그대로 쓴다. */
export function fullAmount(item: Item) {
  if (item.unit === '%') return 100
  return measured(item.unit) ? (packOf(item) ?? item.amount) : 1
}

/** 말하거나 적은 양을 전에 쓰던 단위에 맞춘다. 확실하지 않으면 그대로 둔다. */
export function matchUnit(amount: Amount, past?: Item): Amount {
  if (!past || past.uncounted || amount.uncounted) return amount
  if (amount.unit !== past.unit && past.unit !== '%') {
    const converted = convertAmount(amount, past)
    if (converted) {
      const size = amount.packSize && convertMetric(amount.packSize, amount.unit, past.unit)
      const packSize = size || packOf(past)
      return { amount: converted, unit: past.unit, ...(packSize ? { packSize } : {}) }
    }
    if (past.unit === '개' && ['모', '롤'].includes(amount.unit)) return { ...amount, unit: '개' }
  }
  const packSize = amount.packSize ?? (amount.unit === past.unit ? packOf(past) : undefined)
  return { ...amount, ...(packSize ? { packSize } : {}) }
}

/** 이름과 양만 아는 물품을 전에 등록한 내용으로 채운다. 이전 날짜는 가져오지 않는다. */
export function itemFrom(
  { name, space, tags, amount }: Pick<Item, 'name' | 'space'> & { tags?: string[]; amount: Amount },
  past?: Item,
): Item {
  return {
    id: newId(),
    name,
    space,
    ...matchUnit(amount, past),
    tags: tags ?? (past?.space === space ? tagsFor(past) : tagsFor({ name, space })),
  }
}
