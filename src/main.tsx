import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownWideNarrow,
  CalendarDays,
  CalendarX2,
  Check,
  ChevronDown,
  Clock3,
  History,
  LayoutGrid,
  List,
  Mic,
  Package,
  PackageOpen,
  Pencil,
  Plus,
  Refrigerator,
  RotateCcw,
  Search,
  Settings,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  TrendingDown,
  Undo2,
  Users,
  X,
} from 'lucide-react'
import {
  amountText,
  appName,
  byExpiry,
  byPurchase,
  categories,
  day,
  daysLeft,
  format,
  inCategory,
  maxAmount,
  nameKey,
  newId,
  rememberTags,
  sameName,
  spaceLabel,
  status,
  tagOptions,
  tagsFor,
  type Category,
  type Inventory,
  type Item,
  type Minimum,
  type RecordItem,
  type Space,
  type Usage,
} from './inventory'
import { Dialog, ItemForm, Preferences, spaceIcons } from './dialogs'
import { MenuPlanner, TagFilter } from './MenuPlanner'
import { VoiceDialog, voiceAvailable, type VoiceResult } from './VoiceDialog'
import { updateAlerts } from './alerts'
import { DuplicateDialog } from './Duplicate'
import { Food } from './Food'
import { HomeScreen } from './HomeScreen'
import { ItemCard } from './ItemCard'
import { Minimums } from './Minimums'
import { minimumOf, setMinimum, shortages } from './minimum'
import { finishItem, register, removeItem, sameItems, type Draft } from './stock'
import { withObject } from './text'
import { saveCompact, savedCompact } from './view'
import {
  combine,
  isEmpty,
  maxOperations,
  operation,
  revert,
  same,
  stepLabel,
  type Operation,
} from './undo'
import { logStep, logUsage } from './usage'
import { UsageSummary } from './UsageSummary'
import { UsageGuide, guideSeen, rememberGuide } from './UsageGuide'
import { FamilyPanel, JoinPanel } from './FamilyPanel'
import { pendingInvite, roleNames } from './invite'
import type { SaveProblem } from './save'
import { AccountButton, AccountPanel, useFridge } from './Account'
import type { Account } from './cloud'
import pantry from './pantry.svg'
import logo from './fridge.svg?inline'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import './style.css'
import './voice.css'
import './features.css'

const sorts = ['소비기한순', '최근 등록순', '이름순', '구매일순']
const sections = ['전체', '냉장고', '팬트리', '생활용품'] as const
const sectionIcons = {
  전체: LayoutGrid,
  냉장고: Refrigerator,
  팬트리: spaceIcons.실온,
  생활용품: spaceIcons.생활용품,
}
const stats = ['전체 물품', '기한 임박', '기한 지남'] as const
const statIcons = [Package, Clock3, CalendarX2]
const pages = { fridge: '우리집 재고', menu: 'AI 메뉴 추천', history: '소비 기록' } as const
const pageIcons = { fridge: Refrigerator, menu: Sparkles, history: History }
type Tab = keyof typeof pages
function currentPage(): Tab {
  const name = location.hash.slice(1)
  return name in pages ? (name as Tab) : 'fridge'
}
const plainSeconds = 2.4
const noticeSeconds = 6
const problems: Record<SaveProblem, string> = {
  conflict: '다른 기기에서 먼저 바뀌어 저장하지 않았어요. 최신 내용을 확인해 주세요.',
  offline: '인터넷에 연결된 뒤 다시 시도해 주세요. 아직 저장하지 않았어요.',
  failed: '저장하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.',
}
type Limit = Pick<Minimum, 'amount' | 'unit'>
type DialogState =
  | {
      type:
        | '물품 추가'
        | '설정'
        | '우리집 이름 변경'
        | '예시 물품 비우기'
        | '기기 동기화'
        | '음성으로 추가·수정'
        | '음성으로 추가'
        | '가족과 함께 쓰기'
        | '가족 초대 받기'
        | '여러 물품 적기'
        | '최소 유지 수량 관리'
        | '사용법 안내'
    }
  | { type: '이미 등록된 물품'; item: Item; minimum?: Limit | null }
  | { type: '집계 삭제'; row: Usage }
  | { type: '같은 물품 하나 더' | '물품 수정' | '물품 삭제' | '소비 완료' | '폐기' | '기록 삭제'; item: Item }

function App({ account }: { account: Account }) {
  const { data, save, ready, error, status: syncStatus } = useFridge(account.session)
  const membership = account.session?.membership
  const canEdit = membership?.role !== 'read'
  const [today, setToday] = useState(day)
  const [page, setPage] = useState(currentPage)
  function navigate(next: Tab) {
    if (next !== page) {
      setPage(next)
      location.hash = next
    }
  }
  const [section, setSection] = useState<Category | '전체'>('전체')
  /** 큰 분류 안에서 냉장이나 냉동만 볼 때의 보관 장소 */
  const [space, chooseSpace] = useState<Space | null>(null)
  function chooseSection(next: Category | '전체') {
    setSection(next)
    chooseSpace(null)
  }
  const [filter, chooseFilter] = useState<(typeof stats)[number]>('전체 물품')
  const [sort, setSort] = useState(sorts[0])
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const [dialog, open] = useState<DialogState | null>(() =>
    pendingInvite() ? { type: '가족 초대 받기' } : null,
  )
  const [menu, setMenu] = useState('')
  const [only, showOnly] = useState<'' | '즐겨찾기' | '재고 부족'>('')
  /** 휴대폰 폭에서만 쓰는 한 줄로 보기 */
  const [compact, setCompact] = useState(savedCompact)
  function toggleCompact() {
    setCompact(!compact)
    saveCompact(!compact)
    setMenu('')
  }
  const [toast, setToast] = useState('')
  const timer = useRef<number>(0)
  // 알림의 버튼처럼 나중에 누르는 동작도 항상 최신 목록을 기준으로 바꾼다.
  const live = useRef(data)
  live.current = data
  const operations = useRef<Operation[]>([])
  const [done, showDone] = useState<Operation[]>([])
  const [undoing, setUndoing] = useState(false)
  const { items, warning, history = [] } = data
  const options = tagOptions(data)
  const hints = {
    past: [...items, ...history],
    space: space ?? (section === '전체' ? undefined : categories[section][0]),
    tags: options,
  }
  const hasSamples = [...items, ...history].some((i) => i.sample)
  const close = () => {
    if (dialog?.type === '사용법 안내') rememberGuide()
    open(null)
  }

  useEffect(() => {
    function changePage() {
      setPage(currentPage())
      setMenu('')
      open(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', changePage)
    return () => window.removeEventListener('hashchange', changePage)
  }, [])
  useEffect(() => {
    const refresh = () => setToday(day())
    const interval = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.menu-area')) setMenu('')
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu('')
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  // 이 기기에서 처음 열었고 목록이 비어 있을 때만 사용법을 보여 준다.
  useEffect(() => {
    if (ready && canEdit && !items.length && !guideSeen()) open((shown) => shown ?? { type: '사용법 안내' })
  }, [ready])
  useEffect(() => {
    if (ready) updateAlerts(items, warning)
  }, [ready, items, warning, today])

  function notify(text: string, seconds = plainSeconds) {
    setToast(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), seconds * 1000)
  }
  function reset() {
    chooseSection('전체')
    chooseFilter('전체 물품')
    setQuery('')
    setTag('')
    showOnly('')
  }
  function setOperations(next: Operation[]) {
    operations.current = next.slice(-maxOperations)
    showDone(operations.current)
  }
  type Options = {
    /** 양만 바꾼 물품의 ID. 이어서 누르면 한 작업으로 묶는다. */
    step?: string
    relative?: boolean
    /** 화면에서 바로 보이는 변경이면 알림을 띄우지 않는다. */
    quiet?: boolean
  }
  /** 목록을 바꾸고 되돌릴 수 있게 기록한다. */
  function commit(
    change: (latest: Inventory) => Inventory,
    label: string,
    { step, relative = !!step, quiet }: Options = {},
  ) {
    const before = live.current
    const after = change(before)
    const op = operation(before, after, label, step)
    if (isEmpty(op)) {
      notify('바뀐 내용이 없어요.')
      return
    }
    const saving = save(before, after, { relative })
    live.current = after
    void saving.then((problem) => {
      if (problem) setOperations(operations.current.filter((other) => other.id !== op.id))
    })
    const merged = combine(operations.current.at(-1), op)
    const others = merged ? operations.current.slice(0, -1) : operations.current
    const shown = merged ?? op
    if (isEmpty(shown)) {
      setOperations(others)
      setToast('')
      return
    }
    setOperations([...others, shown])
    if (quiet) setToast('')
    else notify(shown.label)
  }
  async function undo() {
    const op = operations.current.at(-1)
    if (!op || undoing) return
    const drop = () => setOperations(operations.current.filter((other) => other.id !== op.id))
    const before = live.current
    const result = revert(before, op)
    const clash = (name?: string) => {
      drop()
      notify(
        `${name ? `‘${name}’의 내용이` : '내용이'} 그 뒤에 바뀌어 되돌리지 않았어요. 지금 내용을 확인해 주세요.`,
        noticeSeconds,
      )
    }
    if ('conflict' in result) return clash(result.conflict)
    if (op.step) {
      drop()
      void save(before, result.data, { relative: true, undo: true })
    } else {
      setUndoing(true)
      const problem = await save(before, result.data, { checked: true, undo: true })
      setUndoing(false)
      if (problem === 'conflict') return clash()
      if (problem) return notify(problems[problem].replace('저장하지', '되돌리지'), noticeSeconds)
      drop()
    }
    notify('되돌렸어요 · ' + op.label)
  }
  /** 목록 전체를 바꾸는 저장. 이전 작업은 더 이상 되돌릴 수 없다. */
  function replaceAll(next: Inventory) {
    setOperations([])
    void save(live.current, next)
  }

  /** `log`는 바꾼 양을 소비 기록에 집계한다. */
  function step(item: Item, amount: number, log: (latest: Inventory) => Inventory, quiet = false) {
    const changed = { ...item, amount }
    const change = (latest: Inventory) => {
      const base = log(latest)
      return { ...base, items: base.items.map((i) => (i.id === item.id ? changed : i)) }
    }
    commit(change, stepLabel(item, changed), { step: item.id, quiet })
  }
  function adjust(item: Item, change: number, restock = false) {
    const amount = Math.min(maxAmount(item.unit), +(item.amount + change).toFixed(3))
    if (amount <= 0) return open({ type: '소비 완료', item })
    const actual = +(amount - item.amount).toFixed(3)
    const log = (latest: Inventory) =>
      restock ? logUsage(latest, item, { bought: actual }) : logStep(latest, item, actual)
    step(item, amount, log, true)
  }
  function toggleFavorite({ id, name }: Item) {
    const on = !live.current.items.find((i) => i.id === id)?.favorite
    commit(
      (latest) => ({
        ...latest,
        items: latest.items.map((item) => {
          if (item.id !== id) return item
          const { favorite, ...rest } = item
          return on ? { ...item, favorite: true } : (rest as Item)
        }),
      }),
      on ? `${withObject(name)} 즐겨찾기에 추가했어요.` : `${withObject(name)} 즐겨찾기에서 뺐어요.`,
    )
  }
  function confirm() {
    if (!dialog) return
    if (dialog.type === '예시 물품 비우기') {
      commit(
        (latest) => ({
          ...latest,
          items: latest.items.filter((i) => !i.sample),
          history: latest.history?.filter((i) => !i.sample),
          usage: latest.usage?.filter((i) => !i.sample),
        }),
        '예시 물품을 비웠어요.',
      )
    } else if (dialog.type === '집계 삭제') {
      const { id } = dialog.row
      commit((latest) => ({ ...latest, usage: latest.usage?.filter((i) => i.id !== id) }), '집계를 삭제했어요.')
    } else if (
      dialog.type === '소비 완료' ||
      dialog.type === '폐기' ||
      dialog.type === '물품 삭제' ||
      dialog.type === '기록 삭제'
    ) {
      const { item, type } = dialog
      const latest = (type === '기록 삭제' ? history : items).find((i) => i.id === item.id)
      if (!latest || !same(latest, item)) {
        close()
        notify('다른 기기에서 변경된 물품이에요. 내용을 확인해 주세요.')
        return
      }
      if (type === '소비 완료' || type === '폐기') finish(item, type)
      // 오늘 잘못 등록해서 지운 물품은 구매에서도 뺀다.
      else if (type === '물품 삭제')
        commit((data) => removeItem(data, item), `${withObject(item.name)} 삭제했어요.`)
      // 소비 기록을 지우면 그 물품의 집계도 모두 지워 요약에 남지 않게 한다.
      else
        commit(
          (data) => ({
            ...data,
            usage: data.usage?.filter((row) => row.item !== item.id),
            history: data.history?.filter((i) => i.id !== item.id),
          }),
          `${item.name} 기록을 삭제했어요.`,
        )
    }
    close()
  }
  function finish(item: Item, event: RecordItem['event']) {
    const name = withObject(item.name)
    commit(
      (latest) => finishItem(latest, item, event),
      event === '폐기' ? `${name} 폐기로 기록했어요.` : `${name} 모두 사용했어요.`,
    )
  }
  function restore(record: RecordItem) {
    const { event, date, ...item } = record
    commit(
      (latest) => ({
        ...logUsage(latest, item, { [event === '폐기' ? 'wasted' : 'used']: -item.amount }, date),
        items: [item, ...latest.items],
        history: latest.history?.filter((i) => i.id !== item.id),
      }),
      `${withObject(item.name)} 목록으로 복원했어요.`,
    )
  }
  /** 등록하거나 기존 물품에 더한다. 구매로 집계한다. */
  function add(draft: Draft, minimum?: Limit | null) {
    const { name } = draft.item
    commit(
      (latest) => {
        const next = register(latest, [draft])
        return minimum === undefined ? next : setMinimum(next, name, minimum)
      },
      draft.target ? `${name} 수량을 더했어요.` : `${withObject(name)} 추가했어요.`,
      { relative: true },
    )
    reset()
  }
  function edit(before: Item, item: Item, minimum?: Limit | null) {
    if (
      !same(
        items.find((i) => i.id === item.id),
        before,
      )
    )
      return notify('다른 기기에서 변경된 물품이에요. 최신 내용을 확인하고 다시 수정해 주세요.', noticeSeconds)
    commit((latest) => {
      let next: Inventory = {
        ...rememberTags(latest, item),
        items: latest.items.map((i) => (i.id === item.id ? item : i)),
      }
      if (minimum !== undefined) return setMinimum(next, item.name, minimum)
      // 이름만 바꾼 물품은 정해 둔 최소 유지 수량도 새 이름으로 옮긴다.
      const old = minimumOf(latest, before.name)
      if (!old || sameName(before.name, item.name) || sameItems(next.items, before.name).length) return next
      next = setMinimum(next, before.name, null)
      return minimumOf(next, item.name) ? next : setMinimum(next, item.name, old)
    }, `${withObject(item.name)} 수정했어요.`)
  }
  function applyVoice(result: VoiceResult) {
    close()
    if (result.type === 'add') {
      const { item, dates } = result.command
      add({ item: { ...item, ...dates, id: newId() } as Item, ...result.choice })
    } else if (result.type === 'stock') {
      commit((latest) => register(latest, result.rows), `물품 ${result.rows.length}개를 등록했어요.`, { relative: true })
      reset()
    } else if (result.type === 'finish') finish(result.item, result.event)
    else if (result.step) {
      const { item, event } = result
      const before = items.find((i) => i.id === item.id)
      if (!before) return
      const used = before.amount - item.amount
      step(before, item.amount, (latest) =>
        event ? logUsage(latest, before, { [event === '폐기' ? 'wasted' : 'used']: used }) : latest,
      )
    } else {
      const before = items.find((i) => i.id === result.item.id)
      if (before) edit(before, result.item)
    }
  }
  const low = new Map(shortages(data, today).map((shortage) => [shortage.minimum.id, shortage]))
  const isLow = (item: Item) => low.has(nameKey(item.name))
  const lowCount = items.filter(isLow).length
  const left = (i: Item) => daysLeft(i.expiry, today)
  const visible = items.filter(
    (i) =>
      (section === '전체' || inCategory(i.space, section)) &&
      (!space || space === i.space) &&
      (filter === '전체 물품' || status(left(i), warning) === filter) &&
      (!tag || tagsFor(i).includes(tag)) &&
      (!only || (only === '즐겨찾기' ? !!i.favorite : isLow(i))) &&
      [i.name, ...tagsFor(i)].some((value) =>
        value.toLowerCase().includes(query.toLowerCase().trim().replace(/^#/, '')),
      ),
  )
  if (sort === sorts[0]) visible.sort(byExpiry)
  if (sort === sorts[3]) visible.sort(byPurchase)
  if (sort === sorts[2]) visible.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  // 고른 정렬 순서는 그대로 두고 즐겨찾기만 앞으로 옮긴다.
  visible.sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite))
  const date = new Date(today + 'T12:00:00').toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })

  return (
    <>
      <header>
        <div className="wrap bar">
          <button
            className="brand"
            onClick={() => {
              navigate('fridge')
              reset()
            }}
          >
            <img src={logo} alt="" />
            {appName}
          </button>
          <nav>
            {(Object.keys(pages) as Tab[]).map((key) => {
              const Icon = pageIcons[key]
              return (
                <button
                  key={key}
                  aria-label={pages[key]}
                  aria-current={page === key ? 'page' : undefined}
                  onClick={() => navigate(key)}
                >
                  <Icon size={17} aria-hidden />
                  <span>{pages[key]}</span>
                </button>
              )
            })}
          </nav>
          <div className="today">
            <CalendarDays size={17} />
            {date}
          </div>
          {canEdit && (
            <button
              className="icon undo"
              disabled={!done.length || undoing}
              aria-label="최근 작업 되돌리기"
              title={done.length ? '되돌리기 · ' + done.at(-1)!.label : '되돌릴 작업이 없어요'}
              onClick={undo}
            >
              <Undo2 size={21} />
            </button>
          )}
          <AccountButton account={account} status={syncStatus} open={() => open({ type: '기기 동기화' })} />
          <button
            className="icon settings"
            disabled={!ready}
            aria-label="설정"
            onClick={() => open({ type: '설정' })}
          >
            <Settings size={22} />
          </button>
        </div>
      </header>
      <main className="wrap">
        {error && (
          <p role="alert" className="sync-error">
            {error}
          </p>
        )}
        {!ready ? (
          <div className="empty">
            <h2>{syncStatus}</h2>
            <p>계정의 재고 정보를 불러오고 있어요. 연결이 계속 지연되면 네트워크를 확인해 주세요.</p>
            <button className="secondary" onClick={() => location.reload()}>
              다시 연결
            </button>
          </div>
        ) : page === 'menu' ? (
          <MenuPlanner
            items={items}
            warning={warning}
            today={today}
            add={canEdit ? () => open({ type: '물품 추가' }) : undefined}
          />
        ) : page === 'history' ? (
          <>
            <h1 className="history-title">소비 기록</h1>
            <UsageSummary
              usage={data.usage ?? (account.session ? undefined : [])}
              today={today}
              remove={canEdit ? (row) => open({ type: '집계 삭제', row }) : undefined}
            />
            <h2 className="record-title">소비 완료·폐기한 물품</h2>
            {canEdit && history.length > 0 && (
              <p className="usage-note">
                복원은 잘못 기록한 물품을 재고로 되돌리고 집계에서도 빼요.
              </p>
            )}
            {!history.length && (
              <div className="empty">
                <History size={42} />
                <h2>아직 옮긴 물품이 없어요</h2>
                <p>물품 메뉴에서 소비 완료 또는 폐기를 선택하면 여기에 기록돼요.</p>
              </div>
            )}
            {history.map((record) => (
              <article key={record.id} className="record">
                <span className="food">
                  <Food name={record.name} space={record.space} />
                </span>
                <div className="record-text">
                  <b>{record.name}</b>{' '}
                  <span className={'badge ' + (record.event === '폐기' ? 'red' : 'green')}>
                    {record.event}
                  </span>
                  <p>
                    {format(record.date)} · {spaceLabel(record.space)} · {amountText(record, ' ')}
                  </p>
                </div>
                {canEdit && (
                  <>
                    <button className="secondary" onClick={() => restore(record)}>
                      <RotateCcw size={16} />
                      복원
                    </button>
                    <button
                      className="icon"
                      aria-label={record.name + ' 기록 삭제'}
                      onClick={() => open({ type: '기록 삭제', item: record })}
                    >
                      <Trash2 size={18} />
                    </button>
                  </>
                )}
              </article>
            ))}
          </>
        ) : (
          <>
            <HomeScreen banner />
            <section className="hero">
              <img className="pantry" src={pantry} alt="" />
              <h1>
                {data.title}
                {canEdit && (
                  <button
                    className="icon"
                    aria-label="우리집 이름 변경"
                    onClick={() => open({ type: '우리집 이름 변경' })}
                  >
                    <Pencil size={17} />
                  </button>
                )}
              </h1>
              {(account.session || account.login) && (
                <button className="family-chip" onClick={() => open({ type: '가족과 함께 쓰기' })}>
                  <Users size={15} />
                  {membership ? '가족 재고 · ' + roleNames[membership.role] : '가족 초대'}
                </button>
              )}
              <div className="stats">
                {stats.map((name, i) => {
                  const Icon = statIcons[i]
                  const count =
                    i === 0 ? items.length : items.filter((x) => status(left(x), warning) === name).length
                  return (
                    <button
                      key={name}
                      className={'stat s' + i}
                      aria-pressed={filter === name}
                      title={i === 1 ? '오늘부터 ' + warning + '일 이내' : name}
                      onClick={() => {
                        reset()
                        chooseFilter(name === filter ? '전체 물품' : name)
                      }}
                    >
                      <span className="bubble">
                        <Icon size={24} />
                      </span>
                      <span>
                        {name}
                        <strong>
                          {count}
                          <small>개</small>
                        </strong>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
            <section className="toolbar" aria-label="물품 관리">
              <div className="tabs">
                {sections.map((name) => {
                  const Icon = sectionIcons[name]
                  return (
                    <button key={name} aria-pressed={section === name} onClick={() => chooseSection(name)}>
                      <Icon size={17} />
                      {name}
                    </button>
                  )
                })}
              </div>
              <div className="tools">
                <label className="search">
                  <Search size={19} />
                  <input
                    type="search"
                    aria-label="물품 검색"
                    placeholder="물품 검색"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <label className="sort">
                  <ArrowDownWideNarrow size={17} />
                  {sort}
                  <ChevronDown size={16} />
                  <select aria-label="정렬" value={sort} onChange={(e) => setSort(e.target.value)}>
                    {sorts.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                {canEdit && (
                  <button className="primary add" onClick={() => open({ type: '물품 추가' })}>
                    <Plus size={20} />
                    물품 추가
                  </button>
                )}
              </div>
            </section>
            {section === '냉장고' && (
              <div className="sub-tabs" role="group" aria-label="냉장·냉동 선택">
                {categories.냉장고.map((name) => {
                  const Icon = spaceIcons[name]
                  return (
                    <button
                      key={name}
                      aria-pressed={space === name}
                      onClick={() => chooseSpace(space === name ? null : name)}
                    >
                      <Icon size={15} />
                      {name}
                    </button>
                  )
                })}
              </div>
            )}
            <div className="quick">
              <button aria-pressed={only === '즐겨찾기'} onClick={() => showOnly(only === '즐겨찾기' ? '' : '즐겨찾기')}>
                <Star size={16} />
                즐겨찾기
              </button>
              {(lowCount > 0 || only === '재고 부족') && (
                <button
                  className="low"
                  aria-pressed={only === '재고 부족'}
                  onClick={() => showOnly(only === '재고 부족' ? '' : '재고 부족')}
                >
                  <TrendingDown size={16} />
                  재고 부족 {lowCount}
                </button>
              )}
              {!!data.minimums?.length && (
                <button onClick={() => open({ type: '최소 유지 수량 관리' })}>
                  <Settings2 size={16} />
                  최소 수량
                </button>
              )}
              <button className="view-toggle" aria-pressed={compact} onClick={toggleCompact}>
                <List size={16} />한 줄로
              </button>
            </div>
            <TagFilter items={items} value={tag} select={setTag} />
            {filter !== '전체 물품' && (
              <button className="filter" onClick={() => chooseFilter('전체 물품')}>
                {filter} {visible.length}개 <X size={15} />
              </button>
            )}
            <section className={compact ? 'grid compact' : 'grid'} aria-label="보관 물품">
              {visible.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  days={left(item)}
                  warning={warning}
                  canEdit={canEdit}
                  menuOpen={menu === item.id}
                  low={low.get(nameKey(item.name))}
                  openMenu={(shown) => setMenu(shown ? item.id : '')}
                  act={(type) => open({ type, item })}
                  adjust={(change, restock) => adjust(item, change, restock)}
                  favorite={() => toggleFavorite(item)}
                  pickTag={(picked) => setTag(tag === picked ? '' : picked)}
                />
              ))}
            </section>
            {!visible.length && (
              <div className="empty">
                <PackageOpen size={42} />
                <h2>{items.length ? '조건에 맞는 물품이 없어요' : '등록한 물품이 없어요'}</h2>
                {items.length ? (
                  <button className="secondary" onClick={reset}>
                    전체 물품 보기
                  </button>
                ) : (
                  <>
                    {canEdit && <p>물품 추가를 눌러 첫 물품을 등록해 보세요.</p>}
                    <button className="secondary" onClick={() => open({ type: '사용법 안내' })}>
                      사용법 보기
                    </button>
                  </>
                )}
              </div>
            )}
            {items.some((i) => i.sample) && (
              <footer>
                처음 사용을 위한 예시 물품이 포함되어 있어요.
                <button onClick={() => open({ type: '예시 물품 비우기' })}>예시 물품 비우기</button>
              </footer>
            )}
          </>
        )}
      </main>
      {ready && canEdit && page === 'fridge' && voiceAvailable() && (
        <button className="voice-button" onClick={() => open({ type: '음성으로 추가·수정' })}>
          <Mic size={21} aria-hidden />
          음성으로 추가·수정
        </button>
      )}
      {dialog && (
        <Dialog title={dialog.type} close={close}>
          {dialog.type === '기기 동기화' ? (
            <AccountPanel
              account={account}
              status={syncStatus}
              family={() => open({ type: '가족과 함께 쓰기' })}
              empty={ready && !membership && !items.length && !history.length}
              migrate={(inventory) => {
                // 계정에 먼저 만들어 둔 집계와 최소 유지 수량은 지우지 않는다.
                const extra = <T extends { id: string }>(mine: T[] = [], theirs: T[] = []) => [
                  ...mine,
                  ...theirs.filter((row) => !mine.some((other) => other.id === row.id)),
                ]
                replaceAll({
                  ...inventory,
                  usage: extra(data.usage, inventory.usage),
                  minimums: extra(data.minimums, inventory.minimums),
                })
                close()
                reset()
              }}
            />
          ) : dialog.type === '사용법 안내' ? (
            <UsageGuide
              online={!!(account.session || account.login)}
              close={close}
              add={
                canEdit && !items.length
                  ? () => {
                      rememberGuide()
                      open({ type: '물품 추가' })
                    }
                  : undefined
              }
            />
          ) : dialog.type === '가족과 함께 쓰기' ? (
            <FamilyPanel account={account} login={() => open({ type: '기기 동기화' })} />
          ) : dialog.type === '가족 초대 받기' ? (
            <JoinPanel account={account} close={close} />
          ) : dialog.type === '음성으로 추가·수정' ||
            dialog.type === '음성으로 추가' ||
            dialog.type === '여러 물품 적기' ? (
            <VoiceDialog
              data={data}
              today={today}
              options={options}
              addOnly={dialog.type !== '음성으로 추가·수정'}
              typed={dialog.type === '여러 물품 적기'}
              hints={hints}
              apply={applyVoice}
              close={close}
            />
          ) : dialog.type === '물품 추가' ||
            dialog.type === '같은 물품 하나 더' ||
            dialog.type === '물품 수정' ? (
            <ItemForm
              voice={
                dialog.type === '물품 추가' && voiceAvailable()
                  ? () => open({ type: '음성으로 추가' })
                  : undefined
              }
              many={dialog.type === '물품 추가' ? () => open({ type: '여러 물품 적기' }) : undefined}
              minimumOf={(name) => minimumOf(data, name)}
              options={options}
              initial={dialog.type === '물품 수정' ? dialog.item : undefined}
              template={dialog.type === '같은 물품 하나 더' ? dialog.item : undefined}
              space={space ?? (section === '전체' ? '냉장' : categories[section][0])}
              close={close}
              submit={(item, minimum) => {
                close()
                if (dialog.type === '물품 수정') edit(dialog.item, item, minimum)
                else if (dialog.type === '물품 추가' && sameItems(items, item.name).length)
                  open({ type: '이미 등록된 물품', item, minimum })
                else add({ item }, minimum)
              }}
            />
          ) : dialog.type === '이미 등록된 물품' ? (
            <DuplicateDialog
              item={dialog.item}
              matches={sameItems(items, dialog.item.name)}
              close={close}
              submit={(choice) => {
                close()
                add({ item: dialog.item, ...choice }, dialog.minimum)
              }}
            />
          ) : dialog.type === '최소 유지 수량 관리' ? (
            <Minimums
              data={data}
              today={today}
              canEdit={canEdit}
              save={(name, value) =>
                commit(
                  (latest) => setMinimum(latest, name, value),
                  value ? `${name} 최소 유지 수량을 바꿨어요.` : `${name} 최소 유지 수량을 해제했어요.`,
                )
              }
            />
          ) : dialog.type === '설정' || dialog.type === '우리집 이름 변경' ? (
            <Preferences
              data={data}
              cloud={!!account.session}
              role={membership?.role}
              family={() => open({ type: '가족과 함께 쓰기' })}
              account={() => open({ type: '기기 동기화' })}
              guide={() => open({ type: '사용법 안내' })}
              close={close}
              simple={dialog.type !== '설정'}
              hasSamples={hasSamples}
              replace={(backup) => {
                // 소비 기록이나 최소 유지 수량이 없던 백업을 불러와도 지금 값은 지우지 않는다.
                const restored = new Set(backup.items.map((item) => item.id))
                replaceAll({
                  ...backup,
                  history: backup.history ?? history.filter((record) => !restored.has(record.id)),
                  usage: backup.usage ?? data.usage,
                  minimums: backup.minimums ?? data.minimums,
                })
                reset()
                close()
                navigate('fridge')
                notify('백업을 불러왔어요.')
              }}
              clear={() => open({ type: '예시 물품 비우기' })}
              submit={(title, warning) => {
                void save(data, { ...data, title, warning })
                close()
                notify('저장했어요.')
              }}
            />
          ) : (
            <div className="confirm">
              <p>
                {dialog.type === '예시 물품 비우기'
                  ? '예시 물품과 해당 소비 기록을 모두 지울까요? 직접 추가한 물품은 그대로 남아요.'
                  : dialog.type === '집계 삭제'
                    ? `‘${dialog.row.name}’의 ${format(dialog.row.date)} 집계를 지울까요? 요약에서도 빠지고 남은 양은 그대로예요.`
                    : 'item' in dialog && (
                      <>
                        ‘{dialog.item.name}’{' '}
                        {dialog.type === '소비 완료'
                          ? '물품을 모두 사용했나요? 소비 기록으로 옮길게요.'
                          : dialog.type === '폐기'
                            ? '물품을 폐기로 기록할까요?'
                            : dialog.type === '기록 삭제'
                              ? '기록을 삭제할까요? 요약과 날짜별 기록에서도 이 물품이 빠져요.'
                              : '물품을 기록 없이 삭제할까요?'}
                      </>
                    )}
              </p>
              <div className="actions">
                <button className="secondary" onClick={close}>
                  취소
                </button>
                <button
                  className={'primary ' + (dialog.type === '소비 완료' ? '' : 'danger')}
                  onClick={confirm}
                >
                  {dialog.type === '예시 물품 비우기' ? '비우기' : dialog.type}
                </button>
              </div>
            </div>
          )}
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={17} /> <span>{toast}</span>
        </div>
      )}
    </>
  )
}
const root = createRoot(document.getElementById('root')!)
function render(account: Account) {
  const { session } = account
  const key = session ? [session.uid, session.membership?.owner, session.membership?.role].join('/') : 'local'
  root.render(<App key={key} account={account} />)
}
if (location.protocol === 'file:') render({})
else if (
  import.meta.env.DEV &&
  !import.meta.env.VITE_FIREBASE_PROJECT_ID &&
  import.meta.env.VITE_USE_EMULATORS !== 'true'
) {
  render({ error: 'Firebase 프로젝트가 연결되지 않았어요.' })
} else {
  root.render(<div className="empty">재고 정보를 불러오고 있어요…</div>)
  import('./cloud')
    .then((module) => module.startCloud(render))
    .catch(() => {
      render({ error: 'Firebase 연결을 확인하고 새로고침해 주세요.' })
    })
}
