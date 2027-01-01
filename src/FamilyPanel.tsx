import { useEffect, useState } from 'react'
import { Copy, DoorOpen, Link, Share2, UserMinus, UserPlus, X } from 'lucide-react'
import { GoogleButton } from './Account'
import type { Account, Session } from './cloud'
import type { Invite, Member } from './family'
import {
  inAppBrowser,
  inviteLink,
  kakaoExternal,
  pendingInvite,
  roleNames,
  setPendingInvite,
  type Role,
} from './invite'

const roles = Object.keys(roleNames) as Role[]

function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (cause) {
      console.warn(message, cause)
      setError(message)
    }
    setBusy(false)
  }
  return { busy, error, run }
}
const retry = '바꾸지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'

function ShareLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setManual(true)
    }
  }
  async function share() {
    try {
      await navigator.share({ title: '우리집 재고 노트', text: '우리집 재고를 함께 써요.', url: link })
    } catch (cause) {
      if ((cause as Error).name !== 'AbortError') setManual(true)
    }
  }
  return (
    <div className="family-link">
      <input aria-label="초대 링크" readOnly value={link} onFocus={(e) => e.target.select()} />
      <div className="actions">
        <button type="button" className="secondary" onClick={copy}>
          <Copy size={16} />
          {copied ? '복사했어요' : '링크 복사'}
        </button>
        {'share' in navigator && (
          <button type="button" className="primary" onClick={share}>
            <Share2 size={16} />
            보내기
          </button>
        )}
      </div>
      <p>한 사람만 쓸 수 있고 7일 뒤에 만료돼요. 가족에게만 보내 주세요.</p>
      {manual && <p role="alert">위 링크를 직접 선택해 복사해 주세요.</p>}
    </div>
  )
}

function OwnerPanel({ family }: { family: Session['family'] }) {
  const [members, setMembers] = useState<Member[]>()
  const [invites, setInvites] = useState<Invite[]>([])
  const [failed, setFailed] = useState(false)
  const [role, setRole] = useState<Role>('edit')
  const [link, setLink] = useState('')
  const [removing, setRemoving] = useState('')
  const { busy, error, run } = useAction()
  useEffect(
    () =>
      family.watch((next) => {
        if (next.members) setMembers(next.members)
        if (next.invites) setInvites(next.invites)
        if (next.failed) setFailed(true)
      }),
    [family],
  )
  return (
    <>
      <p>초대한 가족은 우리집 재고의 물품과 소비 기록을 함께 봐요. 내 이메일 주소도 가족에게 보여요.</p>
      <fieldset>
        <legend>가족에게 줄 권한</legend>
        <div className="places">
          {roles.map((name) => (
            <button key={name} type="button" aria-pressed={role === name} onClick={() => setRole(name)}>
              {roleNames[name]}
            </button>
          ))}
        </div>
      </fieldset>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() =>
          run(
            async () => setLink(inviteLink(await family.invite(role))),
            '초대 링크를 만들지 못했어요. 인터넷 연결을 확인해 주세요.',
          )
        }
      >
        <UserPlus size={17} />
        초대 링크 만들기
      </button>
      {link && <ShareLink key={link} link={link} />}
      {(error || failed) && <p role="alert">{error || '가족 목록을 불러오지 못했어요. 다시 열어 주세요.'}</p>}
      <section aria-label="함께 쓰는 가족">
        <h3>함께 쓰는 가족</h3>
        {members && !members.length && <p>아직 함께 쓰는 가족이 없어요.</p>}
        {members?.map(({ uid, email, role: current }) => (
          <div key={uid} className="family-row">
            <b>{email}</b>
            {removing === uid ? (
              <>
                <button type="button" className="secondary" onClick={() => setRemoving('')}>
                  취소
                </button>
                <button
                  type="button"
                  className="secondary danger-text"
                  disabled={busy}
                  onClick={() => run(() => family.remove(uid), retry)}
                >
                  내보내기
                </button>
              </>
            ) : (
              <>
                <select
                  aria-label={email + ' 권한'}
                  value={current}
                  disabled={busy}
                  onChange={(e) => run(() => family.setRole(uid, e.target.value as Role), retry)}
                >
                  {roles.map((name) => (
                    <option key={name} value={name}>
                      {roleNames[name]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon"
                  aria-label={email + ' 내보내기'}
                  onClick={() => setRemoving(uid)}
                >
                  <UserMinus size={18} />
                </button>
              </>
            )}
          </div>
        ))}
      </section>
      {invites.length > 0 && (
        <section aria-label="보낸 초대">
          <h3>아직 쓰지 않은 초대</h3>
          {invites.map(({ code, role: given, expires }) => (
            <div key={code} className="family-row">
              <b>
                <Link size={15} /> {roleNames[given]} ·{' '}
                {expires.getTime() > Date.now()
                  ? expires.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) + '까지'
                  : '만료됨'}
              </b>
              <button
                type="button"
                className="icon"
                aria-label={roleNames[given] + ' 초대 취소'}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await family.cancel(code)
                    if (link === inviteLink(code)) setLink('')
                  }, retry)
                }
              >
                <X size={18} />
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  )
}

function MemberPanel({ session }: { session: Session }) {
  const [leaving, setLeaving] = useState(false)
  const { busy, error, run } = useAction()
  const { ownerEmail, role } = session.membership!
  return (
    <>
      <p>
        <strong>{ownerEmail}</strong>님의 재고를 함께 쓰고 있어요. 내 권한은 <b>{roleNames[role]}</b>이에요.
      </p>
      <p>
        나가면 우리집 재고로 돌아가요. 가족 재고의 물품은 그대로 남고, 다시 들어오려면 새 초대가 필요해요.
      </p>
      {leaving ? (
        <div className="actions">
          <button type="button" className="secondary" onClick={() => setLeaving(false)}>
            취소
          </button>
          <button
            type="button"
            className="primary danger"
            disabled={busy}
            onClick={() =>
              run(session.family.leave, '나가지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.')
            }
          >
            나가고 우리집 재고 쓰기
          </button>
        </div>
      ) : (
        <button type="button" className="secondary" onClick={() => setLeaving(true)}>
          <DoorOpen size={17} />
          가족 재고에서 나가기
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}

export function FamilyPanel({ account, login }: { account: Account; login: () => void }) {
  const { session } = account
  return (
    <div className="account-panel family">
      {!session ? (
        <>
          <p>가족을 초대하려면 먼저 Google 계정으로 로그인해 주세요.</p>
          <button type="button" className="primary" onClick={login}>
            로그인하러 가기
          </button>
        </>
      ) : session.membership ? (
        <MemberPanel session={session} />
      ) : (
        <OwnerPanel family={session.family} />
      )}
    </div>
  )
}

export function JoinPanel({ account, close }: { account: Account; close: () => void }) {
  const { session, login } = account
  const [code] = useState(pendingInvite)
  const [invite, setInvite] = useState<Invite | null>()
  const [failed, setFailed] = useState(false)
  const { busy, error, run } = useAction()
  useEffect(() => {
    if (!session || !code) return
    session.family.find(code).then(setInvite, () => setFailed(true))
  }, [session, code])
  function dismiss() {
    setPendingInvite(null)
    close()
  }
  const external = code && kakaoExternal(inviteLink(code))
  const problem = failed
    ? '초대를 확인하지 못했어요. 인터넷 연결을 확인하고 링크를 다시 열어 주세요.'
    : invite === null
      ? '이미 사용했거나 만료된 초대예요. 가족에게 새 링크를 받아 주세요.'
      : invite && invite.owner === session?.uid
        ? '내가 만든 초대 링크예요. 가족에게 보내 주세요.'
        : invite && session?.membership
          ? session.membership.ownerEmail +
            '님의 재고를 이미 함께 쓰고 있어요. 먼저 나간 뒤 링크를 다시 열어 주세요.'
          : ''
  if (!session)
    return (
      <div className="account-panel family">
        <p>가족 재고를 함께 쓰는 초대를 받았어요. Google 계정으로 로그인하면 함께 쓸 수 있어요.</p>
        {inAppBrowser() ? (
          <>
            <p role="alert">
              지금 열린 메신저 화면에서는 Google 로그인이 막혀 있어요. Chrome이나 Safari에서 열어 주세요.
            </p>
            {external ? (
              <a className="primary" href={external}>
                다른 브라우저로 열기
              </a>
            ) : (
              code && <ShareLink link={inviteLink(code)} />
            )}
          </>
        ) : login ? (
          <GoogleButton
            busy={busy}
            onClick={() => run(login, '로그인을 마치지 못했어요. 팝업을 허용한 뒤 다시 시도해 주세요.')}
          />
        ) : (
          <p role="alert">{account.error || '지금은 로그인할 수 없어요. 링크를 다시 열어 주세요.'}</p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    )
  return (
    <div className="account-panel family">
      {problem ? (
        <>
          <p role="alert">{problem}</p>
          <button type="button" className="secondary" onClick={dismiss}>
            닫기
          </button>
        </>
      ) : !invite ? (
        <p>초대를 확인하고 있어요…</p>
      ) : (
        <>
          <p>
            <strong>{invite.ownerEmail}</strong>님이 재고를 함께 쓰자고 초대했어요. 권한은{' '}
            <b>{roleNames[invite.role]}</b>
            이에요.
          </p>
          <p>
            참여하면 가족 재고가 보이고, 내 이메일 주소가 초대한 가족에게 보여요. 우리집 재고의 물품은
            지워지지 않고 나가면 다시 보여요.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={dismiss}>
              거절
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  // 참여가 확정되면 화면이 바로 새로 열리므로 먼저 비우고, 실패하면 되돌린다.
                  setPendingInvite(null)
                  try {
                    await session.family.join(invite)
                  } catch (cause) {
                    setPendingInvite(invite.code)
                    throw cause
                  }
                }, '참여하지 못했어요. 초대가 만료됐거나 이미 사용됐을 수 있어요.')
              }
            >
              함께 쓰기
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </div>
  )
}
