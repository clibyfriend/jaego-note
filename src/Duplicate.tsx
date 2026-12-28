import { useState } from 'react'
import { Check } from 'lucide-react'
import { amountText, format, dateLabel, number, packOf, spaceLabel, type Item } from './inventory'
import { convertAmount, datesOf, mergeAmount, sameDates, type Draft } from './stock'
import { withSubject } from './text'

export const dateText = (item: Item) =>
  item.expiry ? '소비기한 ' + format(item.expiry) : dateLabel(item) || '날짜 없음'
export const describeItem = (item: Item) =>
  [spaceLabel(item.space), amountText(item), dateText(item)].join(' · ')

/** 단위를 확실히 바꿀 수 있는 것끼리 더한 총 재고. 예) 1,500ml + 2팩 */
export function totalText(items: Item[]) {
  const totals: Item[] = []
  for (const item of items) {
    if (item.uncounted) continue
    const at = totals.findIndex((total) => convertAmount(item, total) !== null)
    if (at < 0) totals.push(item)
    else {
      const amount = +(totals[at].amount + convertAmount(item, totals[at])!).toFixed(3)
      totals[at] = { ...totals[at], amount }
    }
  }
  const texts = totals.map(({ amount, unit }) => number(amount) + unit)
  return [...texts, ...(items.some((item) => item.uncounted) ? ['수량 모름'] : [])].join(' + ')
}
/** 날짜나 보관 장소가 다르거나 단위를 바꿀 수 없으면 따로 등록하는 편이 좋다. */
export const shouldSeparate = (item: Item, matches: Item[]) =>
  !matches.some((m) => mergeAmount(item, m) && sameDates(item, m) && item.space === m.space)

type Choice = Pick<Draft, 'target' | 'newDates'>
function Existing({ item, match, chosen, pick }: { item: Item; match: Item; chosen: boolean; pick: () => void }) {
  const possible = mergeAmount(item, match) !== null
  return (
    <button type="button" aria-pressed={chosen} disabled={!possible} onClick={pick}>
      <span className="radio">{chosen && <Check size={13} />}</span>
      <span>
        <b>{describeItem(match)}</b>
        {!possible && <small>{item.uncounted || match.uncounted ? '수량이 없어' : '단위가 달라'} 합칠 수 없어요.</small>}
      </span>
    </button>
  )
}
/** 합치면 달라지는 내용. 날짜가 다르면 어느 날짜를 남길지 직접 고르게 한다. */
function MergeNotes({
  item,
  target,
  value,
  change,
}: {
  item: Item
  target: Item
  value: Choice
  change: (value: Choice) => void
}) {
  const added = mergeAmount(item, target)
  if (added === null) return null
  const [oldPack, newPack] = [packOf(target), packOf(item)]
  const converted = item.unit !== target.unit && newPack
  const total = { ...target, amount: +(target.amount + added).toFixed(3) }
  return (
    <div className="merge-notes">
      <p>
        합친 뒤 <b>{amountText(total)}</b>
      </p>
      {!sameDates(item, target) && (
        <div className="places" role="group" aria-label="합친 뒤 쓸 날짜">
          <button type="button" aria-pressed={!value.newDates} onClick={() => change({ ...value, newDates: false })}>
            {dateText(target)} 유지
          </button>
          {Object.keys(datesOf(item)).length > 0 && (
            <button type="button" aria-pressed={!!value.newDates} onClick={() => change({ ...value, newDates: true })}>
              {dateText(item)}로 변경
            </button>
          )}
        </div>
      )}
      {item.space !== target.space && <p>보관 장소는 기존 물품의 {spaceLabel(target.space)}로 합쳐져요.</p>}
      {!converted && oldPack && newPack && oldPack !== newPack && (
        <p>
          한 통 용량이 달라요. 기존 {number(oldPack)}
          {target.unit}를 기준으로 통 수를 보여 줘요.
        </p>
      )}
    </div>
  )
}

/** 목록 안에서 물품마다 고르는 등록 방식 */
export function DuplicateChoice({
  item,
  matches,
  value,
  change,
}: {
  item: Item
  matches: Item[]
  value: Choice
  change: (value: Choice) => void
}) {
  const target = matches.find((m) => m.id === value.target)
  return (
    <div className="duplicate" role="group" aria-label={item.name + ' 등록 방식'}>
      <p>
        이미 등록된 {withSubject(item.name)} 있어요. 총 {totalText(matches)}
      </p>
      <div className="match-list">
        <button type="button" aria-pressed={!target} onClick={() => change({})}>
          <span className="radio">{!target && <Check size={13} />}</span>
          <span>
            <b>새 물품으로 등록{shouldSeparate(item, matches) ? ' (권장)' : ''}</b>
          </span>
        </button>
        {matches.map((match) => (
          <Existing
            key={match.id}
            item={item}
            match={match}
            chosen={match === target}
            pick={() => change({ target: match.id })}
          />
        ))}
      </div>
      {target && <MergeNotes item={item} target={target} value={value} change={change} />}
    </div>
  )
}

/** 한 물품을 직접 등록할 때의 중복 안내 */
export function DuplicateDialog({
  item,
  matches,
  submit,
  close,
}: {
  item: Item
  matches: Item[]
  submit: (choice: Choice) => void
  close: () => void
}) {
  const possible = matches.filter((m) => mergeAmount(item, m) !== null)
  const [value, change] = useState<Choice>({
    target: (possible.find((m) => sameDates(item, m) && item.space === m.space) ?? possible[0])?.id,
  })
  const target = matches.find((m) => m.id === value.target)
  const separate = shouldSeparate(item, matches)
  return (
    <div className="duplicate-dialog">
      <p>
        이미 등록된 <b>{withSubject(item.name)}</b> 있어요.
      </p>
      <div className="match-list" role="group" aria-label="등록된 물품">
        {matches.map((match) => (
          <Existing
            key={match.id}
            item={item}
            match={match}
            chosen={match === target}
            pick={() => change({ target: match.id })}
          />
        ))}
      </div>
      <p>
        현재 총 재고 <b>{totalText(matches)}</b>
      </p>
      <p className="hint">
        지금 등록할 물품: {describeItem(item)}
        {separate && possible.length > 0 && ' · 날짜나 보관 장소가 달라 새 물품으로 등록하는 걸 권장해요.'}
      </p>
      {target && <MergeNotes item={item} target={target} value={value} change={change} />}
      <div className="stack">
        <button className={separate ? 'secondary' : 'primary'} disabled={!target} onClick={() => submit(value)}>
          기존 물품에 수량 추가
        </button>
        <button className={separate ? 'primary' : 'secondary'} onClick={() => submit({})}>
          새 물품으로 등록
        </button>
        <button className="secondary" onClick={close}>
          취소
        </button>
      </div>
    </div>
  )
}
