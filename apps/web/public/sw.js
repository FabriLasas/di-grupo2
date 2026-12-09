// Service worker de la web del cliente: solo muestra los avisos de pedidos (Web Push).
// No guarda nada en caché: la web siempre se carga de la red.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  let data = {}
  try { data = e.data ? e.data.json() : {} } catch { data = { title: 'FINO', body: e.data?.text() ?? '' } }
  const url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/'
  e.waitUntil(self.registration.showNotification(data.title || 'FINO', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || 'fino',
    renotify: true,
    data: { url },
  }))
})

// Tocar el aviso abre (o enfoca) el seguimiento del pedido.
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const target = new URL(e.notification.data?.url || '/', self.location.origin).href
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const same = wins.find((w) => w.url === target)
    if (same) return same.focus()
    const any = wins.find((w) => new URL(w.url).origin === self.location.origin)
    if (any) { await any.focus(); return any.navigate(target) }
    return self.clients.openWindow(target)
  })())
})
