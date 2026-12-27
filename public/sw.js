// 소비기한 알림 전용 서비스 워커. 화면 파일을 캐시하거나 요청을 가로채지 않는다.
// 저장 형식은 src/alerts.ts와 함께 바꾼다.
const cacheName = 'fridge-alerts'
const stateUrl = '/expiry-alerts.json'
const lastDayUrl = '/expiry-alerts-day'
const maxNames = 3
const quietUntil = 8
const quietFrom = 22

const localDay = (now) =>
  [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')

async function check() {
  const cache = await caches.open(cacheName)
  const saved = await cache.match(stateUrl)
  if (!saved) return
  const { items, warning } = await saved.json()
  const now = new Date()
  const today = localDay(now)
  const last = await cache.match(lastDayUrl)
  if (last && (await last.text()) === today) return
  const soon = items
    .map(({ name, expiry }) => ({ name, days: (Date.parse(expiry) - Date.parse(today)) / 86400000 }))
    .filter(({ days }) => days >= 0 && days <= warning)
    .sort((a, b) => a.days - b.days)
  if (!soon.length) return
  const names = soon.slice(0, maxNames).map(({ name, days }) => name + (days ? ' D-' + days : ' 오늘까지'))
  const rest = soon.length - names.length
  await self.registration.showNotification('소비기한이 얼마 남지 않은 물품 ' + soon.length + '개', {
    body: names.join(', ') + (rest ? ' 외 ' + rest + '개' : ''),
    tag: 'expiry',
    icon: '/icon-192.png',
    lang: 'ko',
    silent: now.getHours() < quietUntil || now.getHours() >= quietFrom,
  })
  await cache.put(lastDayUrl, new Response(today))
}

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('message', (event) => {
  if (event.data === 'check') event.waitUntil(check())
})
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'expiry') event.waitUntil(check())
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => {
      return windows.length ? windows[0].focus() : self.clients.openWindow('/#fridge')
    }),
  )
})
