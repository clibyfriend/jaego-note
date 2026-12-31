import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownWideNarrow,
  CalendarDays,
  CalendarX2,
  Check,
  ChevronDown,
  Clock3,
  LayoutGrid,
  List,
  Mic,
  Package,
  PackageOpen,
  Pencil,
  Plus,
  Refrigerator,
  Search,
  Settings,
  Settings2,
  Sparkles,
  Star,
  TrendingDown,
  Undo2,
  Users,
  X,
} from 'lucide-react'
import {
  appName,
  byExpiry,
  byPurchase,
  categories,
  day,
  daysLeft,
  inCategory,
  maxAmount,
  nameKey,
  newId,
  rememberTags,
  sameName,
  status,
  tagOptions,
  tagsFor,
  type Category,
  type Inventory,
  type Item,
  type Minimum,
  type Space,
} from './inventory'
import { Dialog, ItemForm, Preferences, spaceIcons } from './dialogs'
import { MenuPlanner, TagFilter } from './MenuPlanner'
import { VoiceDialog, voiceAvailable, type VoiceResult } from './VoiceDialog'
import { updateAlerts } from './alerts'
import { DuplicateDialog } from './Duplicate'
import { HomeScreen } from './HomeScreen'
import { ItemCard } from './ItemCard'
import { Minimums } from './Minimums'
import { minimumOf, setMinimum, shortages } from './minimum'
import { register, removeItem, sameItems, type Draft } from './stock'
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
  undoSeconds,
  type Operation,
} from './undo'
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
const pages = { fridge: '우리집 재고', menu: 'AI 메뉴 추천' } as const
const pageIcons = { fridge: Refrigerator, menu: Sparkles }
type Tab = keyof typeof pages
function currentPage(): Tab {
  const name = location.hash.slice(1)
  return name in pages ? (name as Tab) : 'fridge'
}
type Action = { label: string; run: () => void }
type Toast = { text: string; actions: Action[] }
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
  | { type: '같은 물품 하나 더' | '물품 수정' | '물품 삭제' | '소비 완료'; item: Item }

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
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<number>(0)
  // 알림의 버튼처럼 나중에 누르는 동작도 항상 최신 목록을 기준으로 바꾼다.
  const live = useRef(data)
  live.current = data
  const operations = useRef<Operation[]>([])
  const [done, showDone] = useState<Operation[]>([])
  const [undoing, setUndoing] = useState(false)
  const { items, warning } = data
  const options = tagOptions(data)
  const hints = {
    past: items,
    space: space ?? (section === '전체' ? undefined : categories[section][0]),
    tags: options,
  }
  const hasSamples = items.some((i) => i.sample)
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

  function notify(text: string, actions: Action[] = [], seconds = plainSeconds) {
    setToast({ text, actions })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), (actions.length ? undoSeconds : seconds) * 1000)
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
  }
  /** 목록을 바꾸고 되돌릴 수 있게 기록한다. */
  function commit(
    change: (latest: Inventory) => Inventory,
    label: string,
    { step, relative = !!step }: Options = {},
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
      setToast(null)
      return
    }
    setOperations([...others, shown])
    notify(shown.label, [{ label: '실행 취소', run: undo }])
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
        [],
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
      if (problem) return notify(problems[problem].replace('저장하지', '되돌리지'), [], noticeSeconds)
      drop()
    }
    notify('되돌렸어요 · ' + op.label)
  }
  /** 목록 전체를 바꾸는 저장. 이전 작업은 더 이상 되돌릴 수 없다. */
  function replaceAll(next: Inventory) {
    setOperations([])
    void save(live.current, next)
  }

  function step(item: Item, amount: number) {
    const changed = { ...item, amount }
    const change = (latest: Inventory) => ({
      ...latest,
      items: latest.items.map((i) => (i.id === item.id ? changed : i)),
    })
    commit(change, stepLabel(item, changed), { step: item.id })
  }
  function adjust(item: Item, change: number) {
    const amount = Math.min(maxAmount(item.unit), +(item.amount + change).toFixed(3))
    if (amount <= 0) return open({ type: '소비 완료', item })
    step(item, amount)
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
        }),
        '예시 물품을 비웠어요.',
      )
    } else if (dialog.type === '소비 완료' || dialog.type === '물품 삭제') {
      const { item, type } = dialog
      const latest = items.find((i) => i.id === item.id)
      if (!latest || !same(latest, item)) {
        close()
        notify('다른 기기에서 변경된 물품이에요. 내용을 확인해 주세요.')
        return
      }
      remove(item, type === '소비 완료')
    }
    close()
  }
  function remove(item: Item, used: boolean) {
    const name = withObject(item.name)
    commit((latest) => removeItem(latest, item), used ? `${name} 모두 사용했어요.` : `${name} 삭제했어요.`)
  }
  /** 등록하거나 기존 물품에 더한다. */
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
      return notify('다른 기기에서 변경된 물품이에요. 최신 내용을 확인하고 다시 수정해 주세요.', [], noticeSeconds)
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
    } else if (result.type === 'finish') remove(result.item, result.event === '소비 완료')
    else if (result.step) {
      const before = items.find((i) => i.id === result.item.id)
      if (before) step(before, result.item.amount)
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
                  adjust={(change) => adjust(item, change)}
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
              empty={ready && !membership && !items.length}
              migrate={(inventory) => {
                // 계정에 먼저 만들어 둔 최소 유지 수량은 지우지 않는다.
                const extra = <T extends { id: string }>(mine: T[] = [], theirs: T[] = []) => [
                  ...mine,
                  ...theirs.filter((row) => !mine.some((other) => other.id === row.id)),
                ]
                replaceAll({
                  ...inventory,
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
                // 최소 유지 수량이 없던 예전 백업을 불러와도 지금 값은 지우지 않는다.
                replaceAll({
                  ...backup,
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
                  ? '예시 물품을 모두 지울까요? 직접 추가한 물품은 그대로 남아요.'
                    : 'item' in dialog && (
                      <>
                        ‘{dialog.item.name}’{' '}
                        {dialog.type === '소비 완료'
                          ? '물품을 모두 사용했나요? 목록에서 뺄게요.'
                          : '물품을 삭제할까요?'}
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
        <div className={'toast' + (toast.actions.length ? ' with-actions' : '')} role="status">
          <Check size={17} /> <span>{toast.text}</span>
          {toast.actions.length > 0 && (
            <div className="toast-actions">
              {toast.actions.map(({ label, run }) => (
                <button
                  key={label}
                  onClick={() => {
                    setToast(null)
                    run()
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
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
