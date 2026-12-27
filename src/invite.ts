export type Role = 'read' | 'edit'
export const roleNames: Record<Role, string> = { read: '보기만', edit: '편집 가능' }

const pendingKey = 'fridge-note.invite'
/** 32자리는 주소를 줄이기 전에 만든 초대다. */
const pattern = /^#join=([0-9A-Za-z]{22}|[0-9a-f]{32})$/

/** 초대 링크로 열었으면 코드를 이 탭에 보관하고 주소에서 지운다. Google 로그인을 다녀와도 남는다. */
function capture() {
  const code = location.hash.match(pattern)?.[1]
  if (!code) return false
  sessionStorage.setItem(pendingKey, code)
  history.replaceState(null, '', location.pathname + location.search)
  return true
}
if (location.protocol !== 'file:') {
  capture()
  window.addEventListener('hashchange', () => {
    if (capture()) location.reload()
  })
}
export const pendingInvite = () => (location.protocol === 'file:' ? null : sessionStorage.getItem(pendingKey))
export function setPendingInvite(code: string | null) {
  if (code) sessionStorage.setItem(pendingKey, code)
  else sessionStorage.removeItem(pendingKey)
}
/** 공유할 때 쓰는 짧은 주소. 배포할 때 정해지며 개발 환경에서는 지금 주소를 쓴다. */
export const shareOrigin: string = import.meta.env.VITE_SHARE_ORIGIN || location.origin
export const inviteLink = (code: string) => shareOrigin + '/#join=' + code

/** Google은 메신저 안의 브라우저에서 로그인을 막는다. */
export const inAppBrowser = () =>
  /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV| Line\//i.test(navigator.userAgent)
export const kakaoExternal = (url: string) =>
  /KAKAOTALK/i.test(navigator.userAgent)
    ? 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url)
    : undefined
