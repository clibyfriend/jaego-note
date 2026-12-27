import type { Item } from './inventory'

// public/sw.js와 같은 이름과 형식을 쓴다.
const cacheName = 'fridge-alerts'
const stateUrl = '/expiry-alerts.json'
const syncTag = 'expiry'
const syncInterval = 12 * 3600000
const settingKey = 'fridge-note.alerts'

type PeriodicSync = {
  register: (tag: string, options: { minInterval: number }) => Promise<void>
  unregister: (tag: string) => Promise<void>
}
type InstallPrompt = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }
type AlertState = { warning: number; items: { name: string; expiry: string }[] }

let latest: AlertState | undefined
let installPrompt: InstallPrompt | undefined
window.addEventListener('beforeinstallprompt', (e) => {
  installPrompt = e as InstallPrompt
})
window.addEventListener('appinstalled', () => {
  installPrompt = undefined
  if (alertsOn()) void registerBackground()
})

export const alertsSupported = () =>
  location.protocol !== 'file:' &&
  window.isSecureContext &&
  'serviceWorker' in navigator &&
  'Notification' in window
export const alertsBlocked = () => Notification.permission === 'denied'
export function alertsOn() {
  if (!alertsSupported() || Notification.permission !== 'granted') return false
  try {
    return localStorage.getItem(settingKey) === 'on'
  } catch {
    return false
  }
}
export const canInstall = () => !!installPrompt
export async function install() {
  const prompt = installPrompt
  installPrompt = undefined
  return (await prompt?.prompt())?.outcome === 'accepted'
}

async function worker() {
  await navigator.serviceWorker.register('/sw.js')
  return navigator.serviceWorker.ready
}
/** 앱을 닫아 둔 동안에도 확인할 수 있으면 true. Chrome에 설치한 앱에서만 허용된다. */
export async function registerBackground() {
  const { periodicSync } = (await worker()) as ServiceWorkerRegistration & { periodicSync?: PeriodicSync }
  if (!periodicSync) return false
  try {
    await periodicSync.register(syncTag, { minInterval: syncInterval })
    return true
  } catch {
    return false // 설치하지 않은 앱에서는 브라우저가 거부한다.
  }
}
async function publish() {
  if (!latest || !alertsOn()) return
  const cache = await caches.open(cacheName)
  await cache.put(stateUrl, new Response(JSON.stringify(latest)))
  const { active } = await worker()
  active?.postMessage('check')
}
/** 화면에 보이는 목록이 바뀔 때마다 부른다. 이 기기 안에만 저장하고 외부로 보내지 않는다. */
export function updateAlerts(items: Item[], warning: number) {
  latest = {
    warning,
    items: items.flatMap(({ name, expiry, sample }) => (expiry && !sample ? [{ name, expiry }] : [])),
  }
  publish().catch((error) => console.warn('소비기한 알림을 갱신하지 못했습니다.', error))
}
export async function turnOnAlerts() {
  if ((await Notification.requestPermission()) !== 'granted') return false
  localStorage.setItem(settingKey, 'on')
  await publish()
  return true
}
export async function turnOffAlerts() {
  localStorage.removeItem(settingKey)
  await caches.delete(cacheName)
  const registration = (await navigator.serviceWorker.getRegistration()) as
    (ServiceWorkerRegistration & { periodicSync?: PeriodicSync }) | undefined
  await registration?.periodicSync?.unregister(syncTag)
}
