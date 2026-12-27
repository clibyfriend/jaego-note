import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import type { Role } from './invite'

export type Membership = { owner: string; ownerEmail: string; role: Role }
export type Member = { uid: string; email: string; role: Role }
export type Invite = { code: string; owner: string; ownerEmail: string; role: Role; expires: Date }
export type Family = {
  invite: (role: Role) => Promise<string>
  cancel: (code: string) => Promise<void>
  watch: (
    receive: (value: { members?: Member[]; invites?: Invite[]; failed?: boolean }) => void,
  ) => () => void
  setRole: (uid: string, role: Role) => Promise<void>
  remove: (uid: string) => Promise<void>
  find: (code: string) => Promise<Invite | null>
  join: (invite: Invite) => Promise<void>
  leave: () => Promise<void>
}
const inviteDays = 7
const codeLength = 22
const codeLetters = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
/** 추측할 수 없는 약 131비트의 코드. 모든 글자가 같은 확률로 나오도록 범위를 넘는 값은 버린다. */
function newCode() {
  const limit = 256 - (256 % codeLetters.length)
  let code = ''
  while (code.length < codeLength) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1))
    if (byte < limit) code += codeLetters[byte % codeLetters.length]
  }
  return code
}

/**
 * 한 사람은 memberships/{자기 uid} 문서 하나로 한 냉장고에만 참여한다.
 * 초대는 한 번만 쓸 수 있다. 참여와 초대 삭제를 한 묶음으로 기록하고 규칙이 이를 확인한다.
 */
export function familyOf(db: Firestore, user: { uid: string; email: string }): Family {
  const members = collection(db, 'memberships')
  const invites = collection(db, 'invites')
  return {
    async invite(role) {
      const code = newCode()
      const batch = writeBatch(db)
      batch.set(doc(invites, code), {
        owner: user.uid,
        ownerEmail: user.email,
        role,
        expires: Timestamp.fromMillis(Date.now() + inviteDays * 86400000),
      })
      await batch.commit()
      return code
    },
    cancel: (code) => deleteDoc(doc(invites, code)),
    watch(receive) {
      const failed = () => receive({ failed: true })
      const mine = where('owner', '==', user.uid)
      const stops = [
        onSnapshot(
          query(members, mine),
          ({ docs }) =>
            receive({
              members: docs.map((d) => ({ uid: d.id, email: d.data().email, role: d.data().role })),
            }),
          failed,
        ),
        onSnapshot(
          query(invites, mine),
          ({ docs }) => receive({ invites: docs.map((d) => readInvite(d.id, d.data())) }),
          failed,
        ),
      ]
      return () => stops.forEach((stop) => stop())
    },
    setRole: (uid, role) => updateDoc(doc(members, uid), { role }),
    remove: (uid) => deleteDoc(doc(members, uid)),
    async find(code) {
      const found = await getDocFromServer(doc(invites, code))
      const data = found.data()
      if (!data) return null
      const invite = readInvite(code, data)
      return invite.expires.getTime() > Date.now() ? invite : null
    },
    async join({ code, owner, ownerEmail, role }) {
      const batch = writeBatch(db)
      batch.set(doc(members, user.uid), {
        owner,
        ownerEmail,
        role,
        code,
        email: user.email,
        joined: serverTimestamp(),
      })
      batch.delete(doc(invites, code))
      await batch.commit()
    },
    leave: () => deleteDoc(doc(members, user.uid)),
  }
}
function readInvite(code: string, data: Record<string, unknown>): Invite {
  const { owner, ownerEmail, role, expires } = data as Omit<Invite, 'code' | 'expires'> & {
    expires: Timestamp
  }
  return { code, owner, ownerEmail, role, expires: expires.toDate() }
}

/** 내가 참여한 냉장고를 알려 준다. 서버가 확인하기 전의 참여·나가기는 아직 반영하지 않는다. */
export function watchMembership(
  db: Firestore,
  uid: string,
  receive: (membership: Membership | undefined) => void,
) {
  return onSnapshot(
    doc(db, 'memberships', uid),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return
      const data = snapshot.data()
      receive(data && { owner: data.owner, ownerEmail: data.ownerEmail, role: data.role })
    },
    (error) => {
      console.warn('가족 냉장고 정보를 확인하지 못했습니다.', error.code)
      receive(undefined)
    },
  )
}
