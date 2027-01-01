import { useState } from 'react'
import { X } from 'lucide-react'
import { amountText, format, type Usage } from './inventory'
import { hasUsage, recentMonths, summarize } from './usage'

const labels = [
  ['used', '소비'],
  ['bought', '구매'],
  ['wasted', '폐기'],
] as const
const recentDays = 5
const monthName = (month: string) => Number(month.slice(5)) + '월'
const dayName = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })

function Counts({ row }: { row: Pick<Usage, 'used' | 'wasted' | 'bought' | 'unit'> }) {
  return (
    <span className="usage-counts">
      {labels
        .filter(([kind]) => row[kind] > 0)
        .map(([kind, label]) => (
          <span key={kind} className={kind}>
            {label} <b>{amountText({ amount: row[kind], unit: row.unit })}</b>
          </span>
        ))}
    </span>
  )
}

export function UsageSummary({
  usage,
  today,
  remove,
}: {
  usage?: Usage[]
  today: string
  /** 보기 권한만 있으면 없다. */
  remove?: (row: Usage) => void
}) {
  const months = recentMonths(today)
  const [picked, setPicked] = useState(months[0])
  const [expanded, setExpanded] = useState(false)
  const month = months.includes(picked) ? picked : months[0]
  if (!usage)
    return (
      <p className="usage-note" role="status">
        소비 집계를 불러오지 못했어요. 연결 상태를 확인하고 잠시 후 다시 열어 주세요.
      </p>
    )
  const totals = summarize(usage, month)
  const rows = usage.filter((row) => row.date.startsWith(month) && hasUsage(row))
  const dates = Array.from(new Set(rows.map((row) => row.date)))
    .sort()
    .reverse()
  return (
    <>
      <section className="usage" aria-label="월별 요약">
        <div className="usage-head">
          <h2>{month === months[0] ? '이번 달' : monthName(month)} 요약</h2>
          <div className="usage-months" role="group" aria-label="달 선택">
            {months.map((m) => (
              <button
                key={m}
                aria-pressed={m === month}
                onClick={() => {
                  setPicked(m)
                  setExpanded(false)
                }}
              >
                {monthName(m)}
              </button>
            ))}
          </div>
        </div>
        {totals.length ? (
          <ul>
            {totals.map((row) => (
              <li key={row.name + row.unit}>
                <b className="usage-name">{row.name}</b>
                <Counts row={row} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="usage-note">집계된 내용이 없어요. 남은 양을 줄이면 소비로 자동 집계돼요.</p>
        )}
      </section>
      {dates.length > 0 && (
        <section className="usage" aria-label="날짜별 기록">
          <h2>날짜별 기록</h2>
          {dates.slice(0, expanded ? undefined : recentDays).map((date) => (
            <div key={date}>
              <h3>{dayName(date)}</h3>
              <ul>
                {rows
                  .filter((row) => row.date === date)
                  .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
                  .map((row) => (
                    <li key={row.id}>
                      <span className="usage-name">{row.name}</span>
                      <Counts row={row} />
                      {remove && (
                        <button
                          className="icon usage-remove"
                          aria-label={`${row.name} ${format(row.date)} 집계 삭제`}
                          onClick={() => remove(row)}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {dates.length > recentDays && !expanded && (
            <button className="secondary" onClick={() => setExpanded(true)}>
              이전 날짜 더 보기
            </button>
          )}
        </section>
      )}
    </>
  )
}
