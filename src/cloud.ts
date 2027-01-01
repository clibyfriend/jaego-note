import { initializeApp, type FirebaseOptions } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  connectAuthEmulator,
  getRedirectResult,
  signOut,
  type User,
} from 'firebase/auth'
import {
  initializeFirestore,
  collection,
  doc,
  writeBatch,
  runTransaction,
  waitForPendingWrites,
  onSnapshot,
  connectFirestoreEmulator,
  persistentLocalCache,
  persistentMultipleTabManager,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  increment as changeBy,
  arrayUnion,
  deleteField,
  query,
  where,
} from 'firebase/firestore'
import { familyOf, watchMembership, type Family, type Membership } from './family'
import {
  day,
  readBackup,
  tagsFor,
  validMinimum,
  validUsage,
  type Inventory,
  type Item,
  type Minimum,
  type RecordItem,
  type Usage,
} from './inventory'
import { SaveError, type SaveMode } from './save'
import { same } from './undo'
import { recentMonths } from './usage'

export type Status = '동기화 중' | '연결 대기' | '동기화 완료' | '저장 대기' | '연결 오류'
type Entry = Item | RecordItem
export type Session = {
  uid: string
  email: string
  /** 가족 냉장고에 참여 중일 때만 있다. 이때 목록은 초대한 사람의 것이다. */
  membership?: Membership
  family: Family
  listen: (receive: (value: Inventory | null, status: Status) => void) => () => void
  write: (before: Inventory, after: Inventory, mode: SaveMode) => Promise<void>
  logout: () => Promise<void>
}
export type Account = { session?: Session; login?: () => Promise<void>; error?: string }
const emulator = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true'
async function configuration(): Promise<FirebaseOptions> {
  if (emulator)
    return {
      apiKey: 'demo-key',
      projectId: 'demo-fridge-note',
      authDomain: 'demo-fridge-note.firebaseapp.com',
    }
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID
  if (projectId && import.meta.env.VITE_FIREBASE_API_KEY) {
    return {
      projectId,
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: projectId + '.firebaseapp.com',
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    }
  }
  // Firebase Hosting reserves this URL and serves this project's web app configuration.
  const response = await fetch('/__/firebase/init.json', { signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error('setup')
  const config = await response.json()
  if (!config.projectId || !config.apiKey || !config.authDomain) throw new Error('setup')
  return config
}

export async function startCloud(show: (account: Account) => void) {
  const config = await configuration()
  const app = initializeApp(config)
  const auth = getAuth(app)
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  })
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8180)
  }
  const login = async () => {
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    if (location.hostname === config.authDomain && /Android/i.test(navigator.userAgent)) {
      await signInWithRedirect(auth, provider)
    } else {
      await signInWithPopup(auth, provider)
    }
  }
  let error: string | undefined
  try {
    await getRedirectResult(auth)
  } catch {
    error = '로그인을 마치지 못했어요. 다시 시도해 주세요.'
  }
  let stopMembership: (() => void) | undefined
  onAuthStateChanged(auth, (user) => {
    stopMembership?.()
    stopMembership = undefined
    if (!user) return show({ login, error })
    error = undefined
    let shown: string | undefined
    stopMembership = watchMembership(db, user.uid, (membership) => {
      const state = membership ? membership.owner + membership.role : 'own'
      if (state === shown) return
      shown = state
      open(user, membership)
    })
  })
  function open(user: User, membership?: Membership) {
    const email = user.email || 'Google 계정'
    const owner = membership?.owner ?? user.uid
    const entries = collection(db, 'users', owner, 'fridge')
    const usages = collection(db, 'users', owner, 'usage')
    // 최소 유지 수량. 예전에 장보기 목록과 함께 두던 이름을 그대로 쓴다.
    const needsAt = collection(db, 'users', owner, 'shopping')
    // 되돌린 물품이 원래 순서로 돌아가도록 마지막으로 본 순서를 기억한다.
    const orders = new Map<string, number>()
    show({
      session: {
        uid: user.uid,
        email,
        membership,
        family: familyOf(db, { uid: user.uid, email }),
        logout: () => signOut(auth),
        listen(receive) {
          // 없앤 장보기의 자료는 냉장고 주인이 열 때 지운다.
          const clean = cleaner(db)
          let usage: Usage[] | undefined
          let needs: Needs | undefined
          let latest: [Inventory, Status] | undefined
          const emit = () => {
            if (latest) receive({ ...latest[0], ...needs, usage }, latest[1])
          }
          // 최소 유지 수량을 읽지 못해도 재고는 계속 쓸 수 있어야 한다.
          const stopNeeds = onSnapshot(
            needsAt,
            { includeMetadataChanges: true },
            (snapshot) => {
              // 처음 여는 기기에서 서버 확인 전의 빈 목록을 "없음"으로 보지 않는다.
              if (snapshot.metadata.fromCache && snapshot.empty && !needs) return
              needs = decodeNeeds(snapshot, orders)
              emit()
              if (!membership) clean(snapshot, (row) => row.id.startsWith('s-'))
            },
            (error) => {
              console.warn('최소 유지 수량을 불러오지 못했습니다.', error.code)
              needs = undefined
              emit()
            },
          )
          const firstDay = recentMonths(day()).at(-1) + '-01'
          // 집계를 읽지 못해도 물품 목록은 계속 쓸 수 있어야 한다. 화면은 usage가 없으면 안내를 보여 준다.
          const stopUsage = onSnapshot(
            query(usages, where('date', '>=', firstDay)),
            (snapshot) => {
              usage = decodeUsage(snapshot)
              emit()
            },
            (error) => {
              console.warn('소비 집계를 불러오지 못했습니다.', error.code)
              usage = undefined
              emit()
            },
          )
          const fail = (status: Status) => {
            latest = undefined
            receive(null, status)
          }
          const stopEntries = onSnapshot(
            entries,
            { includeMetadataChanges: true },
            (snapshot) => {
              const { fromCache, hasPendingWrites } = snapshot.metadata
              if (fromCache && snapshot.empty && !hasPendingWrites) {
                fail('연결 대기')
                return
              }
              try {
                latest = [
                  decode(snapshot, orders),
                  hasPendingWrites ? '저장 대기' : fromCache ? '연결 대기' : '동기화 완료',
                ]
              } catch {
                fail('연결 오류')
                return
              }
              emit()
            },
            () => fail('연결 오류'),
          )
          return () => {
            stopUsage()
            stopNeeds()
            stopEntries()
          }
        },
        async write(before, after, mode) {
          if (auth.currentUser?.uid !== user.uid) throw new Error('account')
          if (membership?.role === 'read') throw new Error('read only')
          const orderOf = (entry: Entity) => (mode.undo ? orders.get(orderKey(entry)) : undefined)
          const writes = plan({ entries, usages, needsAt }, before, after, mode, orderOf)
          await (mode.checked ? commitChecked(db, writes) : commitBatch(db, writes))
        },
      },
    })
  }
}

type Needs = Pick<Inventory, 'minimums'>
const orderKey = (entry: Entity) =>
  ('event' in entry ? 'record/' : 'space' in entry ? 'item/' : 'min/') + entry.id
function decodeEntry({ order, amountMilli, ...fields }: DocumentData) {
  return { ...fields, amount: amountMilli / 1000 } as Entity
}
const byOrder = (snapshot: QuerySnapshot) =>
  [...snapshot.docs].sort((a, b) => (b.data().order ?? 0) - (a.data().order ?? 0))

function decodeNeeds(snapshot: QuerySnapshot, orders: Map<string, number>): Needs {
  const minimums: Minimum[] = []
  for (const row of byOrder(snapshot)) {
    // 장보기 문서(s-)는 `cleaner`가 지우고, 예전 재고 점검일(audit)은 읽지 않고 둔다.
    if (!row.id.startsWith('m-')) continue
    const data = row.data()
    const entry = decodeEntry(data)
    if (validMinimum(entry as Minimum)) minimums.push(entry as Minimum)
    else {
      console.warn('형식이 다른 최소 유지 수량을 건너뜁니다.', row.id)
      continue
    }
    orders.set(orderKey(entry), data.order)
  }
  return { minimums }
}

function decode(snapshot: QuerySnapshot, orders: Map<string, number>): Inventory {
  const result: Inventory = { title: '우리집 재고', warning: 3, items: [] }
  const history: RecordItem[] = []
  for (const found of byOrder(snapshot)) {
    const row = found.data()
    if (!row.id) {
      result.title = row.title
      result.warning = row.warning
      result.customTags = row.customTags ?? []
      continue
    }
    const item = decodeEntry(row) as Entry
    orders.set(orderKey(item), row.order)
    if ('event' in item) history.push(item)
    else result.items.push(item)
  }
  return readBackup(JSON.stringify({ ...result, history }))
}

function decodeUsage(snapshot: QuerySnapshot): Usage[] {
  return snapshot.docs.flatMap((doc) => {
    const { usedMilli, wastedMilli, boughtMilli, ...fields } = doc.data()
    const row = {
      ...fields,
      ...{ used: usedMilli / 1000, wasted: wastedMilli / 1000, bought: boughtMilli / 1000 },
    } as Usage
    if (validUsage(row)) return [row]
    console.warn('형식이 다른 소비 집계를 건너뜁니다.', doc.id)
    return []
  })
}

const deletesPerBatch = 400
async function removeAll(db: Firestore, rows: QueryDocumentSnapshot[]) {
  for (let at = 0; at < rows.length; at += deletesPerBatch) {
    const batch = writeBatch(db)
    for (const row of rows.slice(at, at + deletesPerBatch)) batch.delete(row.ref)
    await batch.commit()
  }
}
const warnLeft = (error: unknown) => console.warn('없앤 기능의 예전 자료를 지우지 못했습니다.', error)
/** 서버에서 확인한 목록에 남은 예전 문서를 지운다. 같은 문서를 두 번 지우지 않는다. */
function cleaner(db: Firestore) {
  const asked = new Set<string>()
  return (snapshot: QuerySnapshot, isOld: (row: QueryDocumentSnapshot) => boolean) => {
    if (snapshot.metadata.fromCache) return
    const old = snapshot.docs.filter((row) => isOld(row) && !asked.has(row.ref.path))
    for (const row of old) asked.add(row.ref.path)
    if (old.length) removeAll(db, old).catch(warnLeft)
  }
}

/** 저장할 문서 한 개. `expected`는 여러 물품을 바꾸는 작업에서 서버 값이 그대로인지 확인할 내용이다. */
type Write = { ref: DocumentReference; expected?: Entity | null } & (
  | { type: 'set'; fields: DocumentData; merge?: boolean }
  | { type: 'update'; fields: DocumentData }
  | { type: 'delete' }
)
type Entity = Entry | Minimum
type Collections = Record<'entries' | 'usages' | 'needsAt', CollectionReference>

/** 하루 집계는 증감분만 더한다. 여러 기기에서 동시에 줄여도 모두 합쳐진다. */
function usageWrites(usages: CollectionReference, before: Usage[] = [], after: Usage[] = []): Write[] {
  const old = new Map(before.map((row) => [row.id, row]))
  const path = (id: string) => doc(usages, encodeURIComponent(id))
  const writes: Write[] = []
  for (const row of after) {
    const prior = old.get(row.id)
    old.delete(row.id)
    if (prior === row) continue
    const { id, item, name, unit, date } = row
    const change = (kind: 'used' | 'wasted' | 'bought') =>
      changeBy(Math.round((row[kind] - (prior?.[kind] ?? 0)) * 1000))
    writes.push({
      type: 'set',
      merge: true,
      ref: path(id),
      fields: {
        ...{ id, item, name, unit, date },
        ...{ usedMilli: change('used'), wastedMilli: change('wasted'), boughtMilli: change('bought') },
      },
    })
  }
  for (const id of old.keys()) writes.push({ type: 'delete', ref: path(id) })
  return writes
}

const milli = (amount: number) => Math.round(amount * 1000)
/** 달라진 필드만 고친다. `relative`면 양을 증감분으로 더해 다른 기기의 변경과 합친다. */
function patchOf(prior: Entity, item: Entity, relative: boolean) {
  const patch: DocumentData = {}
  const [old, next] = [prior, item] as unknown as Record<string, unknown>[]
  for (const [key, value] of Object.entries(next))
    if (key !== 'amount' && value !== undefined && JSON.stringify(old[key]) !== JSON.stringify(value))
      patch[key] = value
  // `total`은 예전 버전이 쓰던 값이라 지우지 않고 그대로 둔다.
  for (const [key, value] of Object.entries(old))
    if (value !== undefined && next[key] === undefined && !['total', 'tags'].includes(key))
      patch[key] = deleteField()
  if ('tags' in prior && prior.tags && !(item as Item).tags) patch.tags = tagsFor(item as Item)
  if (item.amount !== prior.amount)
    patch.amountMilli =
      relative && item.unit === prior.unit
        ? changeBy(milli(item.amount) - milli(prior.amount))
        : milli(item.amount)
  return patch
}

const records = ({ items, history = [] }: Inventory) => byId<Entry>([...items, ...history])
const byId = <T extends { id: string }>(rows: T[] = []) => new Map<string, T>(rows.map((row) => [row.id, row]))

// 달라진 문서와 필드만 쓴다. 목록과 소비 기록 사이를 옮긴 물품은 문서 하나를 교체한다.
function plan(
  { entries, usages, needsAt }: Collections,
  before: Inventory,
  after: Inventory,
  { relative = false }: SaveMode,
  orderOf: (entry: Entity) => number | undefined,
): Write[] {
  const writes: Write[] = []
  let order = Date.now() * 1000
  function compare<T extends Entity>(
    old: Map<string, T>,
    next: Map<string, T>,
    path: (id: string) => DocumentReference,
    moved: (a: T, b: T) => boolean = () => false,
  ) {
    for (const [id, prior] of old)
      if (!next.has(id)) writes.push({ type: 'delete', ref: path(id), expected: prior })
    for (const [id, item] of next) {
      const prior = old.get(id)
      if (prior === item) continue
      if ('sample' in item && item.sample) throw new Error('sample')
      if (id.length > 150) throw new Error('invalid id')
      const ref = path(id)
      if (!prior || moved(prior, item)) {
        const { amount, ...rest } = item
        const fields = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))
        writes.push({
          type: 'set',
          ref,
          expected: prior ?? null,
          fields: { ...fields, amountMilli: milli(amount), order: orderOf(item) ?? order-- },
        })
      } else {
        const fields = patchOf(prior, item, relative)
        if (Object.keys(fields).length) writes.push({ type: 'update', ref, fields, expected: prior })
      }
    }
  }
  compare(
    records(before),
    records(after),
    (id) => doc(entries, 'i-' + encodeURIComponent(id)),
    (a, b) => 'event' in a !== 'event' in b,
  )
  compare(byId(before.minimums), byId(after.minimums), (id) => doc(needsAt, 'm-' + encodeURIComponent(id)))
  const added = (after.customTags ?? []).filter((t) => !before.customTags?.includes(t))
  if (before.title !== after.title || before.warning !== after.warning || added.length)
    writes.push({
      type: 'set',
      merge: true,
      ref: doc(entries, 'settings'),
      fields: {
        title: after.title,
        warning: after.warning,
        ...(added.length ? { customTags: arrayUnion(...added) } : {}),
      },
    })
  return [...writes, ...usageWrites(usages, before.usage, after.usage)]
}

const connectionLimit = 10000
const within = <T>(work: Promise<T>) =>
  Promise.race([
    work,
    new Promise<never>((_, reject) => setTimeout(() => reject(new SaveError('offline')), connectionLimit)),
  ])

/** 서버의 최신 값을 확인하고 한꺼번에 저장한다. 하나라도 달라졌으면 아무것도 저장하지 않는다. */
async function commitChecked(db: Firestore, writes: Write[]) {
  if (!navigator.onLine) throw new SaveError('offline')
  await within(waitForPendingWrites(db))
  await runTransaction(db, async (transaction) => {
    const checked = writes.filter((write) => write.expected !== undefined)
    const found = await Promise.all(checked.map((write) => transaction.get(write.ref)))
    checked.forEach(({ expected }, i) => {
      const data = found[i].data()
      if (!same(data && decodeEntry(data), expected ?? undefined)) throw new SaveError('conflict')
    })
    for (const write of writes) {
      if (write.type === 'set') transaction.set(write.ref, write.fields, { merge: !!write.merge })
      else if (write.type === 'update') transaction.update(write.ref, write.fields)
      else transaction.delete(write.ref)
    }
  })
}
async function commitBatch(db: Firestore, writes: Write[]) {
  const batch = writeBatch(db)
  for (const write of writes) {
    if (write.type === 'set') batch.set(write.ref, write.fields, { merge: !!write.merge })
    else if (write.type === 'update') batch.update(write.ref, write.fields)
    else batch.delete(write.ref)
  }
  await batch.commit()
}
