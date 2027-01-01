import {
  amountText,
  type Inventory,
  type Item,
  type Minimum,
  type RecordItem,
  type Usage,
} from './inventory'
import { withObject } from './text'

/** 되돌릴 수 있는 작업 수 */
export const maxOperations = 10
/** 이 시간 안에 같은 물품의 양을 이어서 바꾸면 한 작업으로 묶는다. */
export const combineSeconds = 7

type Entity = Item | RecordItem | Minimum
const lists = ['items', 'history', 'minimums'] as const
type List = (typeof lists)[number]
type Place = { index: number; value: Entity }
type Patch = { list: List; id: string; before?: Place; after?: Place }
type Counts = Pick<Usage, 'used' | 'wasted' | 'bought'>
const kinds = ['used', 'wasted', 'bought'] as const
type UsageChange = { row: Usage; change: Counts }
export type Operation = {
  id: number
  label: string
  patches: Patch[]
  /** 집계는 값이 아니라 늘어난 양을 기억해, 되돌릴 때 다른 기기에서 더한 양을 남긴다. */
  usage: UsageChange[]
  /** 양만 늘리거나 줄인 작업이면 그 물품의 ID */
  step?: string
  time: number
}

/** 저장 과정에서 달라질 수 있는 필드 순서, 빈 값, 옛 `total`을 빼고 비교한다. */
const stable = (value: unknown) =>
  value === undefined
    ? undefined
    : JSON.stringify(
        Object.entries(value as object)
          .filter(([key, v]) => v !== undefined && key !== 'total')
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      )
export const same = (a: unknown, b: unknown) => a === b || stable(a) === stable(b)

function index(data: Inventory) {
  const found = new Map<string, Patch & { place: Place }>()
  for (const list of lists)
    (data[list] ?? []).forEach((value: Entity, i) => {
      found.set(list + '/' + value.id, { list, id: value.id, place: { index: i, value } })
    })
  return found
}
const samePlace = (a?: Place, b?: Place) => same(a?.value, b?.value)
const round = (value: number) => +value.toFixed(3)
const nextId = (() => {
  let id = 0
  return () => ++id
})()

export function operation(before: Inventory, after: Inventory, label: string, step?: string): Operation {
  const [old, next] = [index(before), index(after)]
  const patches: Patch[] = []
  for (const key of new Set([...old.keys(), ...next.keys()])) {
    const [a, b] = [old.get(key), next.get(key)]
    if (!samePlace(a?.place, b?.place))
      patches.push({ list: (a ?? b)!.list, id: (a ?? b)!.id, before: a?.place, after: b?.place })
  }
  const usage: UsageChange[] = []
  const priorRows = new Map((before.usage ?? []).map((row) => [row.id, row]))
  const nextRows = new Map((after.usage ?? []).map((row) => [row.id, row]))
  for (const id of new Set([...priorRows.keys(), ...nextRows.keys()])) {
    const [a, b] = [priorRows.get(id), nextRows.get(id)]
    if (a === b) continue
    const change = { used: 0, wasted: 0, bought: 0 }
    for (const kind of kinds) change[kind] = round((b?.[kind] ?? 0) - (a?.[kind] ?? 0))
    if (kinds.some((kind) => change[kind])) usage.push({ row: (b ?? a)!, change })
  }
  return { id: nextId(), label, patches, usage, ...(step ? { step } : {}), time: Date.now() }
}

export const isEmpty = (op: Operation) => !op.patches.length && !op.usage.length

/** 이어서 누른 수량 버튼을 한 작업으로 합친다. 그사이 다른 곳에서 바뀌었으면 합치지 않는다. */
export function combine(last: Operation | undefined, op: Operation): Operation | undefined {
  if (!last?.step || last.step !== op.step || op.time - last.time > combineSeconds * 1000) return
  const [a, b] = [last.patches[0], op.patches[0]]
  if (!a?.before || !b?.after || !same(a.after?.value, b.before?.value)) return
  const usage = [...last.usage]
  for (const { row, change } of op.usage) {
    const at = usage.findIndex((entry) => entry.row.id === row.id)
    if (at < 0) usage.push({ row, change })
    else {
      const sum = { ...usage[at].change }
      for (const kind of kinds) sum[kind] = round(sum[kind] + change[kind])
      usage[at] = { row, change: sum }
    }
  }
  const [before, after] = [a.before.value as Item, b.after.value as Item]
  const patches = same(before, after) ? [] : [{ ...a, after: b.after }]
  return {
    ...op,
    label: stepLabel(before, after),
    patches,
    usage: usage.filter(({ change }) => kinds.some((kind) => change[kind])),
  }
}
export function stepLabel(before: Item, after: Item) {
  const change = round(after.amount - before.amount)
  const text = amountText({ ...after, amount: Math.abs(change), packSize: undefined })
  return `${after.name} ${withObject(text)} ${change < 0 ? '사용했어요' : '늘렸어요'}.`
}

export type Reverted = { data: Inventory } | { conflict: string }
/** 바꾼 물품만 이전 값으로 되돌린다. 하나라도 그 뒤에 달라졌으면 아무것도 되돌리지 않는다. */
export function revert(data: Inventory, op: Operation): Reverted {
  const current = index(data)
  const next: Record<List, Entity[]> = {
    items: [...data.items],
    history: [...(data.history ?? [])],
    minimums: [...(data.minimums ?? [])],
  }
  for (const { list, id, after, before } of op.patches) {
    const now = current.get(list + '/' + id)?.place
    if (!samePlace(now, after)) return { conflict: ((now ?? after ?? before)!.value as Item).name }
  }
  for (const { list, before, after, id } of op.patches) {
    if (before && after) next[list] = next[list].map((row) => (row.id === id ? before.value : row))
    else if (after) next[list] = next[list].filter((row) => row.id !== id)
  }
  const returning = op.patches.flatMap(({ list, before, after }) => (before && !after ? [{ list, ...before }] : []))
  for (const { list, index: at, value } of returning.sort((a, b) => a.index - b.index))
    next[list].splice(Math.min(at, next[list].length), 0, value)
  let usage = data.usage
  for (const { row, change } of op.usage) {
    const prior = usage?.find((r) => r.id === row.id)
    const restored: Usage = { ...(prior ?? { ...row, used: 0, wasted: 0, bought: 0 }) }
    for (const kind of kinds) restored[kind] = Math.max(0, round(restored[kind] - change[kind]))
    usage = prior ? usage!.map((r) => (r === prior ? restored : r)) : [...(usage ?? []), restored]
  }
  const { history, minimums, ...rest } = data
  return {
    data: {
      ...rest,
      items: next.items as Item[],
      ...(history || next.history.length ? { history: next.history as RecordItem[] } : {}),
      ...(minimums || next.minimums.length ? { minimums: next.minimums as Minimum[] } : {}),
      ...(usage ? { usage } : {}),
    },
  }
}
