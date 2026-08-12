/* Service worker — offline support.

   App shell: network first, so a deployed fix reaches installed PWAs on
   the next launch; the cached copy is the offline fallback.
   Fonts: cache first, because they never change and Google serves them
   from another origin.
   /api/*: never touched — the shared deck must not be served from cache,
   and a stale photo would outlive the card it belongs to. */

const CACHE = 'noha-deck-v5';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './data.js',
  './app.js',
  './manifest.json',
  './icon.svg'
];

const SHELL_FILES = ['/index.html', '/styles.css', '/config.js', '/data.js', '/app.js', '/manifest.json'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;

  const url = new URL(e.request.url);

  /* The shared deck and its photos always come from the network. */
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;

  /* Fonts live on another origin and are immutable — cache first.
     Their responses are opaque, so we can't inspect status; that's fine,
     an opaque hit still renders. */
  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        return res;
      }).catch(() => hit))
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  const isAppShell = url.pathname === '/' || url.pathname.endsWith('/') ||
    SHELL_FILES.some(f => url.pathname.endsWith(f));

  if (isAppShell) {
    e.respondWith(
      fetch(e.request).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(e.request).then(hit => hit || caches.match('./index.html')))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then(hit => {
      if (hit) return hit;
      return fetch(e.request).then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => {
        /* Only a page request may fall back to the shell. Handing index.html
           to an <img> or a stylesheet just produces a confusing broken asset. */
        if (e.request.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    })
  );
});
