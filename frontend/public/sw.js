/* Meridian service worker: offline app shell, and web push.
 *
 * Served from /sw.js (Expo copies `public/` to the site root). Plain JS: no
 * imports, no build step.
 *
 * Caching, in one paragraph. Hashed bundles and fonts (/_expo/static, /assets)
 * never change under one name, so they are cache-first. The page itself is
 * network-first so a new deploy is picked up on the next load, with the cached
 * copy as the offline fallback; with nothing cached yet, /offline.html says so.
 * API calls go to another origin and are never touched here. On localhost and
 * LAN dev addresses nothing is cached at all, so a stale bundle can never
 * hide an edit.
 */

const VERSION = 'v1';
const SHELL_CACHE = `meridian-shell-${VERSION}`;
const ASSET_CACHE = `meridian-assets-${VERSION}`;
const SHELL = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/badge-96.png',
];

const host = self.location.hostname;
const DEV =
  host === 'localhost' ||
  host === '127.0.0.1' ||
  host === '[::1]' ||
  /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host) ||
  ['8081', '19006'].includes(self.location.port);

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      if (!DEV) {
        const cache = await caches.open(SHELL_CACHE);
        // One missing file must not fail the whole install.
        await Promise.allSettled(SHELL.map(url => cache.add(url)));
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keep = [SHELL_CACHE, ASSET_CACHE];
      for (const key of await caches.keys()) {
        if (key.startsWith('meridian-') && !keep.includes(key)) await caches.delete(key);
      }
      if (DEV) {
        // Leftovers from a production build opened on this address earlier.
        for (const key of keep) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function networkFirstPage(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      // Every route is the same single page, so one entry serves them all.
      cache.put('/', response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match('/');
    return cached || (await caches.match('/offline.html')) || Response.error();
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(ASSET_CACHE)).put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then(response => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || refresh;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (DEV || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === '/sw.js') return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
  } else if (url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request).catch(() => Response.error()));
  } else {
    event.respondWith(staleWhileRevalidate(request).catch(() => Response.error()));
  }
});

/* ---- Push ---------------------------------------------------------------- */

self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const options = {
    body: payload.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: payload.tag || undefined,
    data: payload.data || {},
    actions: payload.actions || [],
    requireInteraction: Boolean(payload.requireInteraction),
  };
  // Browsers require every push to show something (userVisibleOnly).
  event.waitUntil(self.registration.showNotification(payload.title || 'Meridian', options));
});

/* Where a notification opens. Mirrors `alertPathFor` in
 * src/features/alerts/webPush.ts: change both together. */
function urlFor(data) {
  switch (data && data.type) {
    case 'risk_alert':
      return data.flagId ? `/map?flagId=${encodeURIComponent(data.flagId)}` : '/map';
    case 'journey_check_in':
      return '/map/journey';
    case 'sos_alert':
      return '/profile/sos-history';
    default:
      return '/profile/alerts';
  }
}

function encodeClick(message) {
  const bytes = new TextEncoder().encode(JSON.stringify(message));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const message = { type: 'meridian:notification-click', data, action: event.action || '' };

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find(client => 'focus' in client);
      if (open) {
        // The page opens the right screen and answers a check-in itself.
        await open.focus();
        open.postMessage(message);
        return;
      }
      // No tab open: start the app on the right path and hand it the click.
      const path = event.action ? '/' : urlFor(data);
      const joiner = path.includes('?') ? '&' : '?';
      await self.clients.openWindow(`${path}${joiner}n=${encodeClick({ data, action: message.action })}`);
    })(),
  );
});
