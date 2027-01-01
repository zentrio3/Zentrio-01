/* Zentrio PWA Service Worker (cache-safe: never caches API, auth, or private media) */
const CACHE_NAME = 'zentrio-pwa-20270101105219-8e4a10';
const PRECACHE_URLS = [
  '/',
  '/site.webmanifest?v=5',
  '/favicon-32x32.png?v=5',
  '/android-chrome-192x192.png?v=5',
  '/android-chrome-512x512.png?v=5',
  '/icon-maskable-192x192.png?v=5',
  '/icon-maskable-512x512.png?v=5',
  '/apple-touch-icon.png?v=5',
  '/zentrio-mark.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function shouldBypass(url) {
  if (url.origin !== self.location.origin) return true;
  const p = url.pathname;
  return (
    p.startsWith('/api/') ||
    p.startsWith('/admin') ||
    p.startsWith('/client') ||
    p.startsWith('/worker') ||
    p.startsWith('/portal') ||
    p.startsWith('/uploads/') ||
    p.startsWith('/health') ||
    p === '/version.json' ||
    p === '/sw.js'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypass(url)) return;

  // Navigation requests: network-first, fall back to cached page or '/'
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('/')))
    );
    return;
  }

  // Static assets (_astro, icons, images, fonts): stale-while-revalidate
  const isStaticAsset =
    url.pathname.startsWith('/_astro/') ||
    url.pathname.startsWith('/assets/') ||
    /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|css|js|webmanifest)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});

// Real OS / Mobile Push Notifications (like web.whatsapp.com)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Zentrio',
    body: 'You have a new workspace update.',
    icon: '/android-chrome-192x192.png?v=5',
    badge: '/favicon-48x48.png?v=5',
    tag: 'zentrio-alert',
    url: '/admin/'
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url: payload.url || '/admin/' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/admin/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes('/admin') && 'focus' in client) {
          client.postMessage({ type: 'NOTIFICATION_CLICK', url: targetUrl });
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
