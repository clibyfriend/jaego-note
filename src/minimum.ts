import { day, daysLeft, nameKey, type Inventory, type Item, type Minimum } from './inventory'
import { convertAmount, sameItems } from './stock'

export type Stock = { amount: number; /** 단위가 다르거나 수량이 없어 더하지 못한 물품 */ others: Item[] }
/** 같은 이름의 재고를 기준 단위로 더한다. 기한이 지난 식품은 뺀다. */
export function stockOf(data: Inventory, { name, unit }: Pick<Minimum, 'name' | 'unit'>, today = day()): Stock {
  const others: Item[] = []
  let amount = 0
  for (const item of sameItems(data.items, name)) {
    const days = daysLeft(item.expiry, today)
    if (item.space !== '생활용품' && days !== null && days < 0) continue
    const converted = convertAmount(item, { unit })
    if (converted === null) others.push(item)
    else amount += converted
  }
  return { amount: +amount.toFixed(3), others }
}

/** 수량 없이 등록한 물품이 있으면 남은 양을 알 수 없다. */
export const isUnknown = (stock: Stock) => stock.others.some((item) => item.uncounted)

export const minimumOf = (data: Inventory, name: string) => {
  const key = nameKey(name)
  return data.minimums?.find((row) => row.id === key)
}
export function setMinimum(
  data: Inventory,
  name: string,
  value: Pick<Minimum, 'amount' | 'unit'> | null,
): Inventory {
  const id = nameKey(name)
  const rows = data.minimums ?? []
  const prior = rows.find((row) => row.id === id)
  if (!value) return prior ? { ...data, minimums: rows.filter((row) => row !== prior) } : data
  if (prior?.amount === value.amount && prior.unit === value.unit) return data
  const row: Minimum = { id, name: prior?.name ?? name.trim(), amount: value.amount, unit: value.unit }
  return { ...data, minimums: prior ? rows.map((r) => (r === prior ? row : r)) : [row, ...rows] }
}

export type Shortage = { minimum: Minimum; stock: Stock }
export const shortages = (data: Inventory, today = day()): Shortage[] =>
  (data.minimums ?? [])
    .map((minimum) => ({ minimum, stock: stockOf(data, minimum, today) }))
    .filter(({ minimum, stock }) => !isUnknown(stock) && stock.amount <= minimum.amount)
