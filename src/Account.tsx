import { useEffect, useState } from 'react'
import { Cloud, CloudOff, CloudCheck, CloudUpload, LogOut, RefreshCw, Users } from 'lucide-react'
import { key, load, type Inventory } from './inventory'
import type { Account, Session, Status } from './cloud'
import { problemOf, type SaveMode, type SaveProblem } from './save'
import { shareOrigin } from './invite'

export function personal(data: Inventory): Inventory {
  return {
    ...data,
    items: data.items.filter((item) => !item.sample),
    history: data.history?.filter((item) => !item.sample),
    usage: data.usage?.filter((row) => !row.sample),
  }
}

/** 예전 목록에는 소비 기록이나 최소 유지 수량이 없다. */
const complete = (data: Inventory): Inventory => ({
  ...data,
  history: data.history ?? [],
  minimums: data.minimums ?? [],
})
export function useFridge(session?: Session) {
  const [data, setData] = useState<Inventory>(() =>
    session ? { title: '우리집 재고', warning: 3, items: [] } : complete(load()),
  )
  const [ready, setReady] = useState(!session)
  const [status, setStatus] = useState<Status>('동기화 중')
  const [error, setError] = useState('')
  useEffect(() => {
    if (session)
      return session.listen((incoming, nextStatus) => {
        if (incoming) {
          setData(incoming)
          setReady(true)
        }
        if (nextStatus === '연결 오류') setReady(false)
        setStatus(nextStatus)
      })
    const sync = (e: StorageEvent) => {
      if (e.key === key && e.newValue) setData(complete(load()))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [session])
  useEffect(() => {
    if (session) return
    try {
      localStorage.setItem(key, JSON.stringify(data))
    } catch {
      setError('이 브라우저에 저장할 수 없어요. 창을 닫기 전에 백업을 저장해 주세요.')
    }
  }, [session, data])
  /** 저장하지 못했으면 이유를 돌려준다. `checked`가 아니면 연결이 끊긴 동안 끝나지 않으므로 기다리지 않는다. */
  async function save(
    before: Inventory,
    next: Inventory,
    mode: SaveMode = {},
  ): Promise<SaveProblem | undefined> {
    setError('')
    if (!session) {
      setData(complete(next))
      return
    }
    try {
      await session.write(before, personal(next), mode)
    } catch (error) {
      const problem = problemOf(error)
      if (problem === 'failed') console.warn('저장하지 못했습니다.', error)
      if (!mode.checked)
        setError('변경 사항을 저장하지 못했어요. 최신 수량과 연결 상태를 확인하고 다시 시도해 주세요.')
      return problem
    }
  }
  return { data, save, ready, status, error }
}

export function AccountButton({
  account,
  status,
  open,
}: {
  account: Account
  status: Status
  open: () => void
}) {
  const Icon = !account.session
    ? Cloud
    : status === '동기화 완료'
      ? CloudCheck
      : status === '저장 대기'
        ? CloudUpload
        : status === '동기화 중'
          ? RefreshCw
          : CloudOff
  const label = account.session ? status : account.login ? 'Google 로그인' : '기기 동기화'
  return (
    <button
      className={'account-btn ' + (account.session ? 'signed' : '')}
      onClick={open}
      title={label}
      aria-label={label}
    >
      <Icon size={19} />
      <span>{label}</span>
    </button>
  )
}

export function GoogleButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button className="secondary google" disabled={busy} onClick={onClick}>
      <svg aria-hidden viewBox="0 0 24 24" width="19" height="19">
        <path
          fill="#4285f4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.07 5.07 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"
        />
        <path
          fill="#34a853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76A6.6 6.6 0 0 1 12 18.64c-2.86 0-5.29-1.93-6.16-4.53H2.17v2.84A11 11 0 0 0 12 23Z"
        />
        <path fill="#fbbc05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.17a11 11 0 0 0 0 9.9Z" />
        <path
          fill="#ea4335"
          d="M12 5.36c1.62 0 3.07.56 4.21 1.65l3.15-3.15A10.57 10.57 0 0 0 12 1 11 11 0 0 0 2.17 7.05l3.67 2.84C6.71 7.29 9.14 5.36 12 5.36Z"
        />
      </svg>
      {busy ? '로그인 중…' : 'Google로 로그인'}
    </button>
  )
}

export function AccountPanel({
  account,
  status,
  empty,
  migrate,
  family,
}: {
  family: () => void
  account: Account
  status: Status
  empty: boolean
  migrate: (data: Inventory) => void
}) {
  const { session, login } = account
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(account.error || '')
  const [local] = useState(() => personal(load()))
  const count = local.items.length + (local.history?.length ?? 0)
  const site = import.meta.env.VITE_FIREBASE_PROJECT_ID
  async function request(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch {
      setError('계정 연결을 마치지 못했어요. 팝업을 허용한 뒤 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="account-panel">
      {session ? (
        <>
          <strong>{session.email}</strong>
          <p>물품과 소비 기록, 설정을 같은 Google 계정으로 로그인한 기기에서 공유해요.</p>
          <div className="sync-state">
            <Cloud size={19} />
            {status}
          </div>
          {empty && count > 0 && (
            <button className="primary" onClick={() => migrate(local)}>
              이 브라우저의 물품과 기록 {count}개 가져오기
            </button>
          )}
          <button className="secondary" onClick={family}>
            <Users size={17} />
            {session.membership ? '함께 쓰는 가족 재고' : '가족과 함께 쓰기'}
          </button>
          <p>다른 기기나 파일에 있는 목록은 백업을 저장한 뒤 설정에서 불러올 수 있어요.</p>
          <button
            disabled={busy || status === '저장 대기'}
            className="secondary"
            onClick={() => request(session.logout)}
          >
            <LogOut size={16} />
            로그아웃
          </button>
        </>
      ) : login ? (
        <>
          <p>PC와 휴대폰에서 같은 Google 계정으로 로그인하면 한쪽에서 바꾼 내용이 다른 쪽에도 반영돼요.</p>
          <GoogleButton busy={busy} onClick={() => request(login)} />
          <p>
            로그인 전의 목록은 이 브라우저에 남아요. 로그인 후 계정의 목록이 비어 있으면 여기서 가져올 수
            있어요.
          </p>
        </>
      ) : (
        <>
          <p>
            지금은 이 브라우저에만 저장하고 있어요. Google 로그인과 동기화는 연결된 웹 버전에서 사용할 수
            있어요.
          </p>
          {site && location.protocol === 'file:' && (
            <a
              className="primary"
              href={shareOrigin + '/'}
              target="_blank"
              rel="noreferrer"
            >
              웹 버전 열기
            </a>
          )}
          <p>기존 목록을 옮기려면 설정에서 백업을 저장한 뒤 웹 버전에 로그인해 불러오세요.</p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
