import { useState } from 'react'
import { Check, Trash2 } from 'lucide-react'
import { amountText, maxAmount, units, type Inventory, type Minimum, type Unit } from './inventory'
import { isUnknown, stockOf } from './minimum'

function MinimumRow({
  minimum,
  data,
  today,
  canEdit,
  save,
}: {
  minimum: Minimum
  data: Inventory
  today: string
  canEdit: boolean
  save: (value: Pick<Minimum, 'amount' | 'unit'> | null) => void
}) {
  const [amount, setAmount] = useState(String(minimum.amount))
  const [unit, setUnit] = useState<Unit>(minimum.unit)
  const valid = Number(amount) >= 0.001 && Number(amount) <= maxAmount(unit)
  const changed = Number(amount) !== minimum.amount || unit !== minimum.unit
  const stock = stockOf(data, minimum, today)
  return (
    <li>
      <div className="minimum-name">
        <b>{minimum.name}</b>
        <small>
          현재 {isUnknown(stock) ? '수량 모름' : amountText({ amount: stock.amount, unit: minimum.unit })}
        </small>
      </div>
      <input
        type="number"
        inputMode="decimal"
        min={0.001}
        max={maxAmount(unit)}
        step={0.001}
        disabled={!canEdit}
        aria-label={minimum.name + ' 최소 유지 수량'}
        value={amount}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setAmount(e.target.value)}
      />
      <select
        aria-label={minimum.name + ' 기준'}
        disabled={!canEdit}
        value={unit}
        onChange={(e) => setUnit(e.target.value as Unit)}
      >
        {units.map((u) => (
          <option key={u}>{u}</option>
        ))}
      </select>
      {canEdit && (
        <>
          <button
            className="icon"
            aria-label={minimum.name + ' 기준 저장'}
            disabled={!changed || !valid}
            onClick={() => save({ amount: Number(amount), unit })}
          >
            <Check size={18} />
          </button>
          <button className="icon" aria-label={minimum.name + ' 기준 삭제'} onClick={() => save(null)}>
            <Trash2 size={17} />
          </button>
        </>
      )}
    </li>
  )
}
export function Minimums({
  data,
  today,
  canEdit,
  save,
}: {
  data: Inventory
  today: string
  canEdit: boolean
  save: (name: string, value: Pick<Minimum, 'amount' | 'unit'> | null) => void
}) {
  const rows = [...(data.minimums ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  return (
    <div className="minimums">
      <p className="hint">
        같은 이름의 재고를 더해 이 양 이하가 되면 재고 부족으로 표시해요. 물품을 모두 써도 기준은 남아요. 기한이 지난 식품은
        재고에서 빼요.
      </p>
      {rows.length ? (
        <ul>
          {rows.map((minimum) => (
            <MinimumRow
              key={minimum.id + minimum.amount + minimum.unit}
              minimum={minimum}
              data={data}
              today={today}
              canEdit={canEdit}
              save={(value) => save(minimum.name, value)}
            />
          ))}
        </ul>
      ) : (
        <div className="empty">
          <h2>정해 둔 기준이 없어요</h2>
          <p>물품을 추가하거나 수정할 때 ‘최소 유지 수량’을 적어 보세요.</p>
        </div>
      )}
    </div>
  )
}
