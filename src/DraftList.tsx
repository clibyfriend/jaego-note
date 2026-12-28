import { useState, type ReactNode } from 'react'
import { CircleHelp, Pencil, Trash2 } from 'lucide-react'
import { ItemForm } from './dialogs'
import { DuplicateChoice } from './Duplicate'
import {
  amountText,
  day,
  measured,
  nameKey,
  noAmount,
  packOf,
  sameName,
  spaceLabel,
  tagsFor,
  type Inventory,
  type Item,
} from './inventory'
import { itemFrom, lastItem, mergeAmount, sameDates, sameItems, type Amount, type Draft } from './stock'
import { parseList, type Heard } from './voiceList'
import type { VoiceHints } from './voice'

const dateKinds = ['소비기한', '구매일', '사용 안 함'] as const
type DateKind = (typeof dateKinds)[number]
export type ItemRow = Draft & {
  type: 'item'
  key: string
  /** 몇 번째로 말한 내용인지. 다시 들으면 같은 번호의 줄을 바꾼다. */
  batch: number
  picked: boolean
  dateKind: DateKind
  unsure?: string
}
export type Row = ItemRow | { type: 'unknown'; key: string; batch: number; text: string; message: string }

let made = 0
const newKey = () => 'row' + ++made
/** 말하지 않은 양은 전에 쓰던 단위로 하나로 본다. */
function oneOf(past?: Item): Amount {
  if (past?.uncounted) return noAmount
  if (!past || past.unit === '%') return { amount: 1, unit: '개' }
  const pack = packOf(past)
  if (pack) return { amount: pack, unit: past.unit, packSize: pack }
  return { amount: 1, unit: measured(past.unit) ? '개' : past.unit }
}
export function rowsFrom(heard: Heard[], data: Inventory, batch: number): Row[] {
  return heard.map((entry) => {
    if (entry.type === 'unknown') return { ...entry, key: newKey(), batch }
    const { name, space, tags, dates, amount, unsure } = entry
    const past = lastItem(data, name)
    const item = { ...itemFrom({ name, space, tags, amount: amount ?? oneOf(past) }, past), ...dates } as Item
    const asksExpiry = past ? !!past.expiry : space !== '생활용품'
    return {
      type: 'item',
      ...{ key: newKey(), batch, item, picked: true },
      dateKind: dates.purchaseDate ? '구매일' : dates.expiry || asksExpiry ? '소비기한' : '사용 안 함',
      ...(unsure ? { unsure } : {}),
    }
  })
}
/** 실제로 저장할 줄. 확인하지 않은 줄이 남아 있으면 `blocked`에 이유가 있다. */
export function ready(rows: Row[]) {
  const picked = rows.filter((row): row is ItemRow => row.type === 'item' && row.picked)
  const blocked = rows.some((row) => row.type === 'unknown')
    ? '알아듣지 못한 말을 고치거나 삭제해 주세요.'
    : picked.some((row) => row.unsure)
      ? '확인이 필요한 물품을 확인하거나 고쳐 주세요.'
      : ''
  return { picked, blocked }
}
function DateField({ row, change }: { row: ItemRow; change: (row: ItemRow) => void }) {
  const { item, dateKind } = row
  function set(kind: DateKind, date: string) {
    const { expiry, purchaseDate, purchaseYear, ...rest } = item
    const dates = !date || kind === '사용 안 함' ? {} : kind === '소비기한' ? { expiry: date } : { purchaseDate: date }
    change({ ...row, dateKind: kind, item: { ...rest, ...dates } as Item })
  }
  return (
    <div className="row-date">
      <select
        aria-label={item.name + ' 날짜 표시'}
        value={dateKind}
        onChange={(e) => {
          const kind = e.target.value as DateKind
          set(kind, kind === '구매일' ? day() : '')
        }}
      >
        {dateKinds.map((kind) => (
          <option key={kind} value={kind}>
            {kind === '사용 안 함' ? '날짜 사용 안 함' : kind}
          </option>
        ))}
      </select>
      {dateKind !== '사용 안 함' && (
        <input
          type="date"
          aria-label={`${item.name} ${dateKind}`}
          min="1900-01-01"
          max={dateKind === '구매일' ? day() : '9999-12-31'}
          value={item.expiry ?? item.purchaseDate ?? ''}
          onChange={(e) => set(dateKind, e.target.value)}
        />
      )}
    </div>
  )
}

/** 여러 물품을 확인하고 고치는 목록. 음성 등록과 여러 개 적기에서 함께 쓴다. */
export function DraftList({
  rows,
  setRows,
  data,
  options,
  hints,
  today,
  children,
}: {
  rows: Row[]
  setRows: (rows: Row[]) => void
  data: Inventory
  /** 고를 수 있는 태그 */
  options: string[]
  hints: VoiceHints
  today: string
  /** 목록 아래의 버튼. 한 물품을 고치는 동안에는 숨긴다. */
  children: ReactNode
}) {
  const [editing, setEditing] = useState('')
  const replace = (key: string, next: Row[]) => setRows(rows.flatMap((row) => (row.key === key ? next : [row])))
  const change = (next: ItemRow) => replace(next.key, [next])
  const items = rows.filter((row) => row.type === 'item')
  const edited = items.find((row) => row.key === editing)
  if (edited) {
    const { unsure, ...sure } = edited
    const done = (next: ItemRow) => {
      change(next)
      setEditing('')
    }
    return (
      <ItemForm
        key={editing}
        initial={edited.item}
        options={options}
        space={edited.item.space}
        close={() => setEditing('')}
        submit={(item) => {
          const { target, newDates, ...rest } = sure
          done({
            ...rest,
            ...(sameName(item.name, edited.item.name) ? { target, newDates } : {}),
            item,
            dateKind: item.expiry ? '소비기한' : item.purchaseDate ? '구매일' : '사용 안 함',
          })
        }}
      />
    )
  }
  const allPicked = items.every((row) => row.picked)
  return (
    <>
      {items.length > 1 && (
        <button
          type="button"
          className="sync-link pick-all"
          onClick={() => setRows(rows.map((row) => (row.type === 'item' ? { ...row, picked: !allPicked } : row)))}
        >
          {allPicked ? '전체 해제' : '전체 선택'}
        </button>
      )}
      <ul className="draft-list">
        {rows.map((row) => {
          if (row.type === 'unknown')
            return (
              <li key={row.key} className="unknown">
                <label>
                  알아듣지 못한 말
                  <input
                    value={row.text}
                    maxLength={200}
                    onChange={(e) => replace(row.key, [{ ...row, text: e.target.value }])}
                  />
                </label>
                <p role="alert">{row.message}</p>
                <div className="row-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={!row.text.trim()}
                    onClick={() =>
                      replace(row.key, rowsFrom(parseList(row.text, data.items, today, hints), data, row.batch))
                    }
                  >
                    다시 읽기
                  </button>
                  <button type="button" className="secondary" onClick={() => replace(row.key, [])}>
                    삭제
                  </button>
                </div>
              </li>
            )
          const { item, key, picked, unsure } = row
          const matches = sameItems(data.items, item.name)
          const earlier = items
            .slice(0, items.indexOf(row))
            .find((other) => other.picked && nameKey(other.item.name) === nameKey(item.name))
          const sum =
            earlier &&
            sameDates(item, earlier.item) &&
            item.space === earlier.item.space &&
            mergeAmount(item, earlier.item)
          const tags = tagsFor(item)
          return (
            <li key={key} className={picked ? '' : 'off'}>
              <div className="draft-main">
                <label className="tick">
                  <input
                    type="checkbox"
                    aria-label={item.name + ' 선택'}
                    checked={picked}
                    onChange={() => change({ ...row, picked: !picked })}
                  />
                </label>
                <div className="draft-text">
                  <b>{item.name}</b>
                  <p>
                    {[amountText(item), spaceLabel(item.space), ...tags.map((tag) => '#' + tag)].join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon"
                  aria-label={item.name + ' 고치기'}
                  onClick={() => setEditing(key)}
                >
                  <Pencil size={17} />
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={item.name + ' 목록에서 빼기'}
                  onClick={() => replace(key, [])}
                >
                  <Trash2 size={17} />
                </button>
              </div>
              {picked && <DateField row={row} change={change} />}
              {unsure && picked && (
                <div className="unsure">
                  <CircleHelp size={17} aria-hidden />
                  <p>{unsure}</p>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      const { unsure: _, ...sure } = row
                      change(sure)
                    }}
                  >
                    맞아요
                  </button>
                </div>
              )}
              {earlier && picked && (
                <div className="unsure">
                  <CircleHelp size={17} aria-hidden />
                  <p>
                    {sum
                      ? '이 목록에 같은 물품이 있어요.'
                      : '이 목록에 같은 물품이 있어요. 날짜, 장소나 단위가 다르거나 수량이 없어 따로 등록돼요.'}
                  </p>
                  {sum && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setRows(
                          rows.flatMap((other) => {
                            if (other === row) return []
                            if (other !== earlier) return [other]
                            const amount = +(earlier.item.amount + sum).toFixed(3)
                            return [{ ...earlier, item: { ...earlier.item, amount } }]
                          }),
                        )
                      }
                    >
                      합치기
                    </button>
                  )}
                </div>
              )}
              {matches.length > 0 && picked && (
                <DuplicateChoice
                  item={item}
                  matches={matches}
                  value={row}
                  change={({ target, newDates }) => change({ ...row, target, newDates })}
                />
              )}
            </li>
          )
        })}
      </ul>
      {items.some((r) => r.picked && r.dateKind !== '사용 안 함' && !r.item.expiry && !r.item.purchaseDate) && (
        <p className="hint">날짜를 비워 둔 물품은 날짜 없이 등록돼요.</p>
      )}
      {children}
    </>
  )
}
