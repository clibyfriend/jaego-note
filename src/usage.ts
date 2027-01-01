import { day, measured, type Inventory, type Item, type Usage } from './inventory'

type Counts = Pick<Usage, 'used' | 'wasted' | 'bought'>
type Tracked = Pick<Item, 'id' | 'name' | 'unit' | 'sample' | 'uncounted'>
/** 화면에서 볼 수 있고 계정에서 불러오는 달의 수(이번 달 포함) */
export const usageMonths = 3
const round = (value: number) => +value.toFixed(3)
const usageId = (item: Tracked, date: string) => [date, item.unit, item.id].join('_')
const kinds = ['used', 'wasted', 'bought'] as const

/** 이번 달부터 거꾸로 센 달 목록. 예) ['2026-12', '2026-11', '2026-10'] */
export function recentMonths(today: string) {
  const [year, month] = today.split('-').map(Number)
  return Array.from({ length: usageMonths }, (_, i) =>
    new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 7),
  )
}

/** 물품의 그날 집계에 더한다. 빼는 경우에는 이미 집계된 양까지만 뺀다. 양을 세지 않는 물품은 집계하지 않는다. */
export function logUsage(
  data: Inventory,
  item: Tracked,
  change: Partial<Counts>,
  date = day(),
): Inventory {
  if (item.uncounted) return data
  const rows = data.usage ?? []
  const id = usageId(item, date)
  const prior = rows.find((row) => row.id === id)
  const next: Usage = {
    ...{ id, item: item.id, name: item.name, unit: item.unit, date },
    ...{ used: prior?.used ?? 0, wasted: prior?.wasted ?? 0, bought: prior?.bought ?? 0 },
    ...(item.sample ? { sample: true } : {}),
  }
  let changed = false
  for (const kind of kinds) {
    const step = Math.max(change[kind] ?? 0, -Math.max(next[kind], 0))
    if (!step) continue
    next[kind] = round(next[kind] + step)
    changed = true
  }
  if (!changed) return data
  return { ...data, usage: [...rows.filter((row) => row !== prior), next] }
}

/**
 * 카드의 ± 버튼으로 바꾼 양을 집계한다. 줄이면 소비다.
 * 늘리면 오늘 잘못 줄인 것을 먼저 되돌리고, 개수로 세는 물품은 남은 만큼을 구매로 본다.
 */
export function logStep(data: Inventory, item: Item, change: number, date = day()) {
  if (change <= 0) return logUsage(data, item, { used: -change }, date)
  const today = data.usage?.find((row) => row.id === usageId(item, date))
  const undone = Math.min(change, Math.max(today?.used ?? 0, 0))
  const counted = !measured(item.unit) && item.unit !== '%'
  return logUsage(data, item, { used: -undone, bought: counted ? change - undone : 0 }, date)
}

export const hasUsage = (row: Counts) => kinds.some((kind) => row[kind] > 0)

/** 한 달의 집계를 이름과 단위별로 합친다. 중간에 이름을 바꾼 물품은 마지막 이름으로 합친다. */
export function summarize(usage: Usage[], month: string) {
  const rows = usage
    .filter((row) => row.date.startsWith(month) && hasUsage(row))
    .sort((a, b) => a.date.localeCompare(b.date))
  const names = new Map(rows.map((row) => [row.item, row.name]))
  const totals = new Map<string, Counts & Pick<Usage, 'name' | 'unit'>>()
  for (const row of rows) {
    const name = names.get(row.item)!
    const key = name + '\n' + row.unit
    const total = totals.get(key) ?? { name, unit: row.unit, used: 0, wasted: 0, bought: 0 }
    for (const kind of kinds) total[kind] = round(total[kind] + Math.max(row[kind], 0))
    totals.set(key, total)
  }
  return [...totals.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}
