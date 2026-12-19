// Service Worker for Segundo Cerebro / Konnect
// Handles Web Push notifications and background notifications

// Production builds inject hashed assets. Never store API, media or authenticated responses.
const assets = /* build-assets */ [];
const shell = 'konnect-shell-' + (assets.find(p => p.startsWith('/assets/index-') && p.endsWith('.js')) || 'dev');
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (assets.length) {
      const cache = await caches.open(shell);
      await cache.addAll(['/', ...assets].map(url => new Request(url, { credentials: 'omit', cache: 'reload' })));
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('konnect-shell-') && key !== shell) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (!assets.length || req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname)) {
    event.respondWith(fetch(req).catch(async () => (await caches.open(shell)).match('/')));
  } else if (assets.includes(url.pathname)) {
    event.respondWith(caches.open(shell).then(async c => (await c.match(url.pathname)) || fetch(req)));
  }
});

self.addEventListener('push', (event) => {
  let data = {
    title: '🎂 Recordatorio de Cumpleaños - Segundo Cerebro',
    body: 'Tienes un cumpleaños próximo en tus contactos.',
    url: '/'
  };

  try {
    if (event.data) {
      data = { ...data, ...event.data.json() };
    }
  } catch (e) {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    data: {
      url: data.url || '/'
    },
    requireInteraction: true
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const urlToOpen = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
