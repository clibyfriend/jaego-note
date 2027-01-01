import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  CircleHelp,
  X,
  Refrigerator,
  Snowflake,
  ShoppingBasket,
  SprayCan,
  Trash2,
  Download,
  Upload,
  Plus,
  Check,
  Mic,
  ListPlus,
  Users,
} from 'lucide-react'
import {
  appName,
  day,
  defaultTags,
  maxAmount,
  measured,
  noAmount,
  packOf,
  newId,
  tagsFor,
  spaceLabel,
  spaces,
  units,
  readBackup,
  download,
  type Inventory,
  type Item,
  type Minimum,
  type Space,
  type Unit,
} from './inventory'
import { AlertSetting } from './AlertSetting'
import { Food } from './Food'
import { HomeScreen } from './HomeScreen'
import { fullAmount } from './stock'
import type { Role } from './invite'

export const spaceIcons = { 냉장: Refrigerator, 냉동: Snowflake, 실온: ShoppingBasket, 생활용품: SprayCan }
type Closable = { close: () => void }
const dateKinds = ['소비기한', '구매일', '사용 안 함'] as const
type DateKind = (typeof dateKinds)[number]
function dateKindOf(item: Item): DateKind {
  if (item.expiry) return '소비기한'
  return item.purchaseDate || item.purchaseYear ? '구매일' : '사용 안 함'
}

export function Dialog({ title, children, close }: Closable & { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-head">
          <h2>{title}</h2>
          <button className="icon" aria-label="닫기" onClick={close}>
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function ItemForm({
  initial,
  template,
  options,
  space,
  close,
  submit,
  voice,
  many,
  minimumOf,
}: Closable & {
  voice?: () => void
  /** 여러 물품을 한꺼번에 적는 화면 열기 */
  many?: () => void
  /** 이름에 정해 둔 최소 유지 수량. 없으면 이 칸을 보여 주지 않는다. */
  minimumOf?: (name: string) => Pick<Minimum, 'amount' | 'unit'> | undefined
  initial?: Item
  /** 새로 등록할 때 이름, 용량 등을 미리 채울 물품. 날짜는 새로 고른다. */
  template?: Item
  options: string[]
  space: Space
  /** `minimum`은 최소 유지 수량을 바꿨을 때만 있다. null이면 해제한다. */
  submit: (i: Item, minimum?: Pick<Minimum, 'amount' | 'unit'> | null) => void
}) {
  const source = initial ?? template
  const [name, setName] = useState(source?.name ?? '')
  const [manual, setManual] = useState<string[] | undefined>(source?.tags)
  const [draft, setDraft] = useState('')
  const [extra, setExtra] = useState<string[]>([])
  const [place, setPlace] = useState(source?.space ?? space)
  const household = place === '생활용품'
  const tags = manual ?? tagsFor({ name, space: place })
  const choices = Array.from(new Set([...options, ...extra])).filter(
    (t) => !household || tags.includes(t) || !defaultTags.includes(t),
  )
  const clean = draft.trim().replace(/^#+/, '').trim()
  function withDraft() {
    if (!clean) return tags
    const tag = choices.find((t) => t.toLowerCase() === clean.toLowerCase()) ?? clean
    return Array.from(new Set([...tags, tag]))
  }
  function addTag() {
    if (!clean) return
    if (!choices.some((t) => t.toLowerCase() === clean.toLowerCase())) setExtra([...extra, clean])
    setManual(withDraft())
    setDraft('')
  }
  const [expiry, setExpiry] = useState(initial?.expiry ?? '')
  const [pickedKind, setDateKind] = useState(source && dateKindOf(source))
  // 생활용품은 대부분 기한이 없어서 따로 고르기 전에는 날짜를 쓰지 않는다.
  const dateKind = pickedKind ?? (household && !expiry ? '사용 안 함' : '소비기한')
  // 연도만 있는 예전 물품은 날짜를 고르기 전까지 연도를 그대로 둔다.
  const oldYear = initial?.purchaseYear
  const [bought, setBought] = useState(initial?.purchaseDate ?? (oldYear ? '' : day()))
  const dates = {
    소비기한: { expiry },
    구매일: !bought && oldYear ? { purchaseYear: oldYear } : { purchaseDate: bought },
    '사용 안 함': {},
  }
  const [unit, setUnit] = useState<Unit>(source?.unit ?? '개')
  const [amount, setAmount] = useState(String(initial?.amount ?? (template ? fullAmount(template) : 1)))
  const [packSize, setPackSize] = useState(String((source && packOf(source)) ?? ''))
  const [uncounted, setUncounted] = useState(!!source?.uncounted)
  const [error, setError] = useState('')
  const savedMinimum = minimumOf?.(name)
  const [typedMinimum, setMinimum] = useState<{ amount: string; unit?: Unit }>()
  const minimumUnit = typedMinimum?.unit ?? (typedMinimum ? unit : (savedMinimum?.unit ?? unit))
  const minimum = typedMinimum?.amount ?? String(savedMinimum?.amount ?? '')
  const newMinimum = () =>
    typedMinimum && (minimum ? { amount: Number(minimum), unit: minimumUnit } : null)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return setError('물품 이름을 입력해 주세요.')
        const item = {
          name: name.trim(),
          tags: withDraft(),
          space: place,
          ...dates[dateKind],
          ...(uncounted
            ? noAmount
            : {
                unit,
                amount: Number(amount),
                ...(measured(unit) && packSize ? { packSize: Number(packSize) } : {}),
              }),
          ...(source?.favorite ? { favorite: true } : {}),
          id: initial?.id ?? newId(),
        } as Item
        submit(item, uncounted ? undefined : newMinimum())
      }}
    >
      {(voice || many) && (
        <div className="add-ways">
          {voice && (
            <button type="button" className="secondary voice-add" onClick={voice}>
              <Mic size={17} />
              음성으로 추가
            </button>
          )}
          {many && (
            <button type="button" className="secondary voice-add" onClick={many}>
              <ListPlus size={17} />
              여러 개 적기
            </button>
          )}
        </div>
      )}
      <label>
        물품 이름
        <span className="name-field">
          <input
            autoFocus
            required
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예) 우유, 달걀"
          />
          {name && (
            <span className="food">
              <Food name={name} space={place} />
            </span>
          )}
        </span>
      </label>
      <fieldset>
        <legend>보관 장소</legend>
        <div className="places storage">
          {spaces.map((text) => {
            const Icon = spaceIcons[text]
            return (
              <button type="button" key={text} aria-pressed={text === place} onClick={() => setPlace(text)}>
                <Icon size={17} />
                {spaceLabel(text)}
              </button>
            )
          })}
        </div>
      </fieldset>
      <fieldset className="date-kind">
        <legend>날짜 표시</legend>
        <div className="places">
          {dateKinds.map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={kind === dateKind}
              onClick={() => setDateKind(kind)}
            >
              {kind}
            </button>
          ))}
        </div>
        {dateKind === '구매일' && (
          <input
            aria-label="구매일"
            type="date"
            required={!oldYear}
            min="1900-01-01"
            max={day()}
            value={bought}
            onChange={(e) => setBought(e.target.value)}
          />
        )}
        {dateKind === '소비기한' && (
          <input
            aria-label="소비기한"
            type="date"
            required
            min="1900-01-01"
            max="9999-12-31"
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
          />
        )}
      </fieldset>
      {dateKind === '사용 안 함' ? (
        <p className="hint">날짜 없이 저장하고 기한 임박·지남에서 제외해요.</p>
      ) : (
        <div className="shortcuts">
          {dateKind === '구매일'
            ? [0, 1, 3, 7, 30].map((n) => (
                <button key={n} type="button" onClick={() => setBought(day(-n))}>
                  {n ? n + '일 전' : '오늘'}
                </button>
              ))
            : [0, 1, 3, 7, 30].map((n) => (
                <button type="button" key={n} onClick={() => setExpiry(day(n))}>
                  {n ? '+' + n + '일' : '오늘'}
                </button>
              ))}
        </div>
      )}
      {dateKind === '구매일' && oldYear && !bought && (
        <p className="hint">{oldYear}년 구매로 등록돼 있어요. 날짜를 고르면 구매일로 바뀌어요.</p>
      )}
      <fieldset className="date-kind">
        <legend>수량</legend>
        <div className="places">
          <button type="button" aria-pressed={!uncounted} onClick={() => setUncounted(false)}>
            수량 적기
          </button>
          <button type="button" aria-pressed={uncounted} onClick={() => setUncounted(true)}>
            수량 없이
          </button>
        </div>
      </fieldset>
      {uncounted ? (
        <p className="hint">소금이나 양념처럼 양을 세지 않는 물품이에요. ‘있음’으로 보여 주고 재고 부족에서 제외해요.</p>
      ) : (
        <div className="numbers">
          <label>
            남은 양
            <input
              type="number"
              inputMode="decimal"
              required
              min={0.001}
              max={maxAmount(unit)}
              step={0.001}
              value={amount}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label>
            단위
            <select
              value={unit}
              onChange={(e) => {
                const next = e.target.value as Unit
                if (next === '%') setAmount('100')
                setUnit(next)
              }}
            >
              {units.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {!uncounted && measured(unit) && (
        <>
          <label>
            한 통 용량 ({unit}, 선택)
            <input
              type="number"
              inputMode="decimal"
              min={0.001}
              max={maxAmount(unit)}
              step={0.001}
              value={packSize}
              placeholder="예) 1000"
              onFocus={(e) => e.target.select()}
              onChange={(e) => setPackSize(e.target.value)}
            />
          </label>
          <p className="hint">적어 두면 남은 양을 ‘1통 + 200ml’처럼 보여 줘요. 남은 양에는 전체를 합쳐 적어요.</p>
        </>
      )}
      {minimumOf && !uncounted && (
        <>
          <div className="numbers">
            <label>
              최소 유지 수량 (선택)
              <input
                type="number"
                inputMode="decimal"
                min={0.001}
                max={maxAmount(minimumUnit)}
                step={0.001}
                value={minimum}
                placeholder="예) 5"
                onFocus={(e) => e.target.select()}
                onChange={(e) => setMinimum({ amount: e.target.value, unit: minimumUnit })}
              />
            </label>
            <label>
              기준
              <select
                value={minimumUnit}
                onChange={(e) => setMinimum({ amount: minimum, unit: e.target.value as Unit })}
              >
                {units.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="hint">같은 이름의 재고를 더해 이 양 이하가 되면 재고 부족으로 표시해요. 비우면 해제돼요.</p>
        </>
      )}
      <fieldset className="tag-editor">
        <legend>
          {household ? '태그' : '음식 태그'} <small>여러 개 선택 가능</small>
        </legend>
        <div className="tag-pills">
          {choices.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed={tags.includes(tag)}
              onClick={() => setManual(tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag])}
            >
              {tags.includes(tag) && <Check size={14} />}
              {tag}
            </button>
          ))}
        </div>
        <div className="new-tag">
          <input
            placeholder="새 태그 이름"
            aria-label="새 태그 이름"
            maxLength={20}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (!e.nativeEvent.isComposing) addTag()
              }
            }}
          />
          <button type="button" className="secondary" disabled={!clean} onClick={addTag}>
            <Plus size={16} />
            태그 추가
          </button>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="actions stick">
        <button className="secondary" type="button" onClick={close}>
          취소
        </button>
        <button className="primary">{initial ? '저장하기' : '추가하기'}</button>
      </div>
    </form>
  )
}

export function Preferences({
  data,
  cloud,
  account,
  simple,
  submit,
  close,
  clear,
  hasSamples,
  replace,
  family,
  guide,
  role,
}: Closable & {
  /** 가족 냉장고에 참여 중일 때의 내 권한 */
  role?: Role
  family: () => void
  guide: () => void
  cloud: boolean
  account: () => void
  replace: (data: Inventory) => void
  data: Inventory
  simple: boolean
  submit: (name: string, warning: number) => void
  clear: () => void
  hasSamples: boolean
}) {
  const readOnly = role === 'read'
  const [title, setTitle] = useState(data.title)
  const [warning, setWarning] = useState(data.warning)
  const file = useRef<HTMLInputElement>(null)
  const [backup, setBackup] = useState<Inventory>()
  const [error, setError] = useState('')
  if (backup)
    return (
      <div className="confirm">
        <p>
          ‘{backup.title}’의 물품 {backup.items.length}개와 소비 기록 {backup.history?.length ?? 0}개를 불러올까요?{' '}
          {cloud
            ? 'Google 계정에 연결된 모든 기기의 목록이 교체되며 예시 물품은 제외돼요.'
            : '지금 저장된 물품과 기록은 백업 내용으로 교체돼요.'}
        </p>
        <div className="actions">
          <button className="secondary" onClick={() => setBackup(undefined)}>
            취소
          </button>
          <button className="primary" onClick={() => replace(backup)}>
            교체하기
          </button>
        </div>
      </div>
    )
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit(title.trim(), warning)
      }}
    >
      <label>
        우리집 이름
        <input
          autoFocus
          disabled={readOnly}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={18}
        />
      </label>
      {!simple && (
        <>
          <label>
            기한 임박 기준
            <select disabled={readOnly} value={warning} onChange={(e) => setWarning(+e.target.value)}>
              {[1, 2, 3, 5, 7, 14].map((n) => (
                <option key={n} value={n}>
                  소비기한 {n}일 전부터
                </option>
              ))}
            </select>
          </label>
          {readOnly && <p className="hint">보기 권한이라 이름과 기준은 바꿀 수 없어요.</p>}
          <HomeScreen />
          <AlertSetting />
          <button type="button" className="secondary family-open" onClick={family}>
            <Users size={17} />
            {role ? '함께 쓰는 가족 재고' : '가족과 함께 쓰기'}
          </button>
          <button type="button" className="secondary family-open" onClick={guide}>
            <CircleHelp size={17} />
            사용법 보기
          </button>
          <p className="hint">
            {cloud
              ? 'Google 계정에 물품과 소비 기록을 자동으로 저장해요.'
              : '지금은 이 브라우저에만 저장돼요. 브라우저 데이터를 지우면 목록과 기록도 삭제돼요.'}{' '}
            <button className="sync-link" type="button" onClick={account}>
              기기 동기화
            </button>
          </p>
          <div className="actions backup">
            <button type="button" className="secondary" onClick={() => download(data)}>
              <Download size={16} />
              백업 저장
            </button>
            {!role && (
              <button type="button" className="secondary" onClick={() => file.current?.click()}>
                <Upload size={16} />
                불러오기
              </button>
            )}
          </div>
          <input
            hidden
            type="file"
            ref={file}
            accept=".json,application/json"
            aria-label="백업 파일"
            onChange={async (e) => {
              const selected = e.target.files?.[0]
              if (!selected) return
              e.target.value = ''
              setError('')
              try {
                if (selected.size > 4_000_000) throw new Error()
                setBackup(readBackup(await selected.text()))
              } catch {
                setError('4MB 이하의 ' + appName + ' 백업 파일을 선택해 주세요.')
              }
            }}
          />
          {error && <p role="alert">{error}</p>}
          {hasSamples && (
            <button type="button" className="clear" onClick={clear}>
              <Trash2 size={16} />
              예시 물품 비우기
            </button>
          )}
        </>
      )}
      <div className="actions">
        <button className="secondary" type="button" onClick={close}>
          {readOnly ? '닫기' : '취소'}
        </button>
        {!readOnly && (
          <button disabled={!title.trim()} className="primary">
            저장하기
          </button>
        )}
      </div>
    </form>
  )
}
