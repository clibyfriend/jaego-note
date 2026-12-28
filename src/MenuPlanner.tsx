import { useRef, useState } from 'react'
import { Check, ChefHat, Clock3, Copy, ExternalLink, Plus, RotateCcw, Tags, X } from 'lucide-react'
import { Food } from './Food'
import { amountText, byExpiry, dateLabel, daysLeft, number, status, tagsFor, type Item } from './inventory'
import './menu.css'

export function TagFilter({
  items,
  value,
  select,
}: {
  items: Item[]
  value: string
  select: (tag: string) => void
}) {
  const tags = Array.from(new Set(items.flatMap(tagsFor)))
  if (!tags.length && !value) return null
  if (value && !tags.includes(value)) tags.push(value)
  return (
    <div className="tag-filter" role="group" aria-label="태그 필터">
      <Tags size={17} aria-hidden />
      <button aria-pressed={!value} onClick={() => select('')}>
        모든 태그
      </button>
      {tags.map((tag) => (
        <button key={tag} aria-pressed={tag === value} onClick={() => select(tag === value ? '' : tag)}>
          {tag}
        </button>
      ))}
    </div>
  )
}

/** prefill은 입력창을 채우는 주소 매개변수다. ChatGPT의 q는 로그아웃 상태에서 바로 전송되므로 prompt를 쓴다. Gemini는 지원하지 않는다. */
const destinations = {
  ChatGPT: { url: 'https://chatgpt.com/', prefill: 'prompt' },
  Claude: { url: 'https://claude.ai/new', prefill: 'q' },
  Gemini: { url: 'https://gemini.google.com/app', prefill: null },
}
type Destination = keyof typeof destinations
/** 주소가 너무 길면 서비스가 거절할 수 있어, 넘으면 채우지 않고 복사한 글을 붙여넣게 한다. */
const maxLinkLength = 7000
function linkFor(provider: Destination, text: string) {
  const { url, prefill } = destinations[provider]
  const link = prefill && url + '?' + prefill + '=' + encodeURIComponent(text)
  return link && link.length <= maxLinkLength ? { url: link, filled: true } : { url, filled: false }
}
const anyCuisine = '아무거나'
const cuisines = [anyCuisine, '한식', '중식', '일식', '양식']
const toggle = (list: string[], value: string) =>
  list.includes(value) ? list.filter((id) => id !== value) : [...list, value]

function describe(item: Item) {
  const tags = tagsFor(item).join(', ')
  return (
    '- ' +
    item.name +
    (tags ? ' (' + tags + ')' : '') +
    (item.uncounted ? '' : ' · 남은 양 ' + number(item.amount) + item.unit) +
    ' · ' +
    item.space
  )
}
function shortDate(item: Item, today: string) {
  if (!item.expiry) return dateLabel(item)
  return item.expiry === today ? '오늘까지' : 'D-' + daysLeft(item.expiry, today)
}
/** 태그 필터나 접힌 목록에 가려진 재료도 보고 뺄 수 있게 고른 재료를 따로 모아 보여 준다. */
function ChosenItems({ items, today, remove }: { items: Item[]; today: string; remove: (id: string) => void }) {
  if (!items.length) return null
  return (
    <div className="chosen-items" role="group" aria-label="선택한 재료">
      {items.map((item) => {
        const twin = items.some((other) => other.id !== item.id && other.name === item.name)
        const label = [item.name, twin && shortDate(item, today)].filter(Boolean).join(' · ')
        return (
          <button key={item.id} aria-label={label + ' 선택에서 빼기'} onClick={() => remove(item.id)}>
            {label}
            <X size={14} />
          </button>
        )
      })}
    </div>
  )
}
function promptFor(main: Item[], soon: Item[], cuisine: string, note: string) {
  if (!main.length) return ''
  return [
    cuisine === anyCuisine
      ? '아래 재료로 만들 수 있는 메뉴 3가지를 한국어로 추천해 줘. 한식, 중식, 양식 등 종류는 상관없어.'
      : '아래 재료로 만들 수 있는 ' + cuisine + ' 메뉴 3가지를 한국어로 추천해 줘.',
    '메인 재료를 중심으로 남은 양 안에서 만들 수 있는 요리를 우선해 줘.',
    '\n[메인 재료]',
    ...main.map(describe),
    ...(soon.length ? ['\n[먼저 쓸 재료] 어울리는 것만 우선 활용해 줘.', ...soon.map(describe)] : []),
    note.trim() ? '\n[요청 사항] ' + note.trim() : '',
    '\n각 메뉴의 조리 시간, 필요한 재료와 분량, 추가로 살 재료, 간단한 조리 순서를 알려 줘. 가장 추천하는 메뉴와 이유도 한 줄로 알려 줘.',
  ]
    .filter(Boolean)
    .join('\n')
}

function Handoff({ text }: { text: string }) {
  const [provider, setProvider] = useState<Destination>('ChatGPT')
  const [result, setResult] = useState<{ text: string; mode: 'copy' | 'open' | 'manual' }>()
  const preview = useRef<HTMLTextAreaElement>(null)
  const mode = result?.text === text ? result.mode : null
  const link = linkFor(provider, text)
  async function copy(open: boolean) {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const field = preview.current
      field?.focus()
      field?.select()
      try {
        if (!document.execCommand('copy')) throw new Error('copy')
      } catch {
        setResult({ text, mode: 'manual' })
        return
      }
    }
    setResult({ text, mode: open ? 'open' : 'copy' })
    if (open) window.open(link.url, '_blank', 'noopener,noreferrer')
  }
  return (
    <section className="planner-box handoff">
      <h2>어디에 물어볼까요?</h2>
      <div className="provider-choices">
        {(Object.keys(destinations) as Destination[]).map((name) => (
          <button
            key={name}
            aria-pressed={provider === name}
            onClick={() => {
              setProvider(name)
              setResult(undefined)
            }}
          >
            {provider === name && <Check size={17} />}
            {name}
          </button>
        ))}
      </div>
      <div className="preview-heading">
        <label htmlFor="recipe-request">요청문 미리보기</label>
        <button onClick={() => copy(false)} disabled={!text}>
          <Copy size={15} />
          {mode === 'copy' ? '복사 완료' : '복사'}
        </button>
      </div>
      <textarea
        ref={preview}
        id="recipe-request"
        value={text}
        readOnly
        placeholder="메인 재료를 하나 이상 고르면 여기에 요청문이 만들어져요."
      />
      <button className="primary launch" onClick={() => copy(true)} disabled={!text}>
        복사하고 {provider} 열기
        <ExternalLink size={17} />
      </button>
      {mode && (
        <p className="copy-result" role="status">
          {mode === 'manual'
            ? '자동 복사가 차단됐어요. 위 요청문을 직접 복사해 주세요.'
            : mode === 'open' && !link.filled
              ? '요청문을 복사했어요. ' + provider + ' 입력창에 붙여넣어 주세요.'
              : '요청문을 복사했어요.'}{' '}
          <a href={link.url} target="_blank" rel="noreferrer">
            {provider} 직접 열기
          </a>
        </p>
      )}
      <p className="recipe-hint">
        {link.filled
          ? '열기를 누르면 요청문이 ' +
            provider +
            '에 전달되어 입력창에 채워져요. 내용을 확인하고 직접 보내세요. 비어 있으면 붙여넣어 주세요.'
          : destinations[provider].prefill
            ? '요청문이 길어 자동으로 채울 수 없어요. 열린 입력창에 붙여넣어 보내세요.'
            : provider + '는 자동으로 채우는 기능이 없어요. 열린 입력창에 붙여넣어 보내세요.'}
      </p>
    </section>
  )
}

export function MenuPlanner({
  items,
  warning,
  today,
  add,
}: {
  items: Item[]
  warning: number
  today: string
  add?: () => void
}) {
  const [chosen, setChosen] = useState<string[]>([])
  const [excluded, setExcluded] = useState<string[]>([])
  const [include, setInclude] = useState(true)
  const [tag, setTag] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [cuisine, setCuisine] = useState(anyCuisine)
  const [note, setNote] = useState('')
  const foods = items.filter((i) => i.space !== '생활용품')
  const demo = foods.length > 0 && foods.every((i) => i.sample)
  const stock = demo ? foods : foods.filter((i) => !i.sample)
  const available = stock.filter((i) => (!i.expiry || i.expiry >= today) && i.amount > 0).sort(byExpiry)
  const main = available.filter((i) => chosen.includes(i.id))
  const urgent = available.filter(
    (i) => !chosen.includes(i.id) && status(daysLeft(i.expiry, today), warning) === '기한 임박',
  )
  const extra = include ? urgent.filter((i) => !excluded.includes(i.id)) : []
  const text = promptFor(main, extra, cuisine, note)
  const shown = available.filter((i) => !tag || tagsFor(i).includes(tag))
  return (
    <div className="planner">
      <div className="planner-heading">
        <div>
          <h1>오늘 뭐 먹을까요?</h1>
          <p>메인 재료를 고르면 AI에 보낼 메뉴 추천 요청문을 만들어 드려요.</p>
        </div>
        {add && (
          <button className="secondary" onClick={add}>
            <Plus size={17} />
            물품 추가
          </button>
        )}
      </div>
      {!available.length ? (
        <div className="planner-box empty">
          <ChefHat size={44} />
          <h2>{stock.length ? '소비기한이 남은 재료가 없어요' : '냉장고에 재료를 먼저 등록해 주세요'}</h2>
          <p>등록한 재료 중 소비기한이 지난 물품은 추천에서 제외돼요.</p>
        </div>
      ) : (
        <div className="planner-grid">
          <div className="planner-box ingredients">
            <div className="ingredient-heading">
              <h2>
                메인 재료 <span>{main.length}개 선택</span>
              </h2>
              <button
                disabled={!main.length && !excluded.length && !tag && include}
                onClick={() => {
                  setChosen([])
                  setExcluded([])
                  setTag('')
                  setInclude(true)
                }}
              >
                <RotateCcw size={15} />
                선택 초기화
              </button>
            </div>
            <ChosenItems items={main} today={today} remove={(id) => setChosen(toggle(chosen, id))} />
            <TagFilter
              items={available}
              value={tag}
              select={(next) => {
                setTag(next)
                setExpanded(false)
              }}
            />
            <div className="ingredient-grid">
              {shown.slice(0, expanded ? undefined : 12).map((item) => (
                <button
                  key={item.id}
                  aria-pressed={chosen.includes(item.id)}
                  onClick={() => setChosen(toggle(chosen, item.id))}
                >
                  <span className="food">
                    <Food name={item.name} space={item.space} />
                  </span>
                  <span>
                    <b>{item.name}</b>
                    <small>
                      {amountText(item)}
                      {shortDate(item, today) && ' · ' + shortDate(item, today)}
                    </small>
                  </span>
                  {chosen.includes(item.id) && <Check size={16} />}
                </button>
              ))}
              {!shown.length && <button onClick={() => setTag('')}>모든 재료 보기</button>}
            </div>
            {shown.length > 12 && (
              <button className="sync-link" style={{ marginTop: 14 }} onClick={() => setExpanded(!expanded)}>
                {expanded ? '접기' : '재료 ' + (shown.length - 12) + '개 더 보기'}
              </button>
            )}
            <p className="recipe-hint">
              {demo ? '예시 재료로 체험 중이에요. ' : ''}소비기한이 지난 물품{' '}
              {stock.length - available.length}개는 제외했어요.
            </p>
            <div className="soon-box">
              <label>
                <Clock3 size={17} />
                기한 임박 재료 함께 쓰기
                <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} />
              </label>
              {include && (
                <div className="soon-items">
                  {urgent.length ? (
                    urgent.map((i) => (
                      <button
                        key={i.id}
                        aria-pressed={!excluded.includes(i.id)}
                        onClick={() => setExcluded(toggle(excluded, i.id))}
                      >
                        {i.name}
                        {excluded.includes(i.id) ? <Plus size={14} /> : <X size={14} />}
                      </button>
                    ))
                  ) : (
                    <p className="recipe-hint">추가로 쓸 기한 임박 재료가 없어요.</p>
                  )}
                </div>
              )}
            </div>
            <div className="meal-options">
              <fieldset>
                <legend>음식 종류</legend>
                <div>
                  {cuisines.map((name) => (
                    <button key={name} aria-pressed={name === cuisine} onClick={() => setCuisine(name)}>
                      {name}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
            <label className="meal-note">
              요청 사항 <small>선택</small>
              <input
                maxLength={250}
                placeholder="예) 맵지 않게, 견과류 제외"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </div>
          <Handoff text={text} />
        </div>
      )}
    </div>
  )
}
