type InstallPrompt = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }
export type Phone = 'iphone' | 'android' | 'in-app'

const hiddenKey = 'fridge-note.home-hidden'
let installPrompt: InstallPrompt | undefined
let installed = false
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault() // 앱의 버튼과 겹치는 Chrome 자체 안내를 막는다.
  installPrompt = e as InstallPrompt
})
window.addEventListener('appinstalled', () => {
  installPrompt = undefined
  installed = true
})

export const canInstall = () => !!installPrompt
export async function install() {
  const prompt = installPrompt
  installPrompt = undefined
  const accepted = (await prompt?.prompt())?.outcome === 'accepted'
  if (accepted) installed = true
  return accepted
}

/** 휴대폰 브라우저로 열었을 때만 종류를 돌려준다. PC와 홈 화면에서 연 앱은 undefined. */
export function phoneBrowser(): Phone | undefined {
  const { userAgent, maxTouchPoints } = navigator
  const standalone =
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (installed || standalone || location.protocol === 'file:') return
  // iPad의 Safari는 Mac으로 표시된다.
  const apple = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  if (!apple && !/Android/.test(userAgent)) return
  if (/KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(userAgent)) return 'in-app'
  return apple ? 'iphone' : 'android'
}
export function homeHidden() {
  try {
    return localStorage.getItem(hiddenKey) === 'yes'
  } catch {
    return false
  }
}
export function hideHome() {
  try {
    localStorage.setItem(hiddenKey, 'yes')
  } catch {
    // 저장이 막힌 브라우저에서는 이번에 연 동안만 숨긴다.
  }
}
