// Keeps a copy of the page on the device so it opens without internet.
// Pages come from the network when it answers quickly, otherwise from the copy.
const CACHE = 'drum-charts-v1';
const FONTS = 'drum-charts-fonts';
const FILES = ['./', 'config.js', 'manifest.webmanifest', 'icon.png',
  'sdk/firebase-app-compat.js', 'sdk/firebase-auth-compat.js', 'sdk/firebase-firestore-compat.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('drum-charts-') && k !== CACHE && k !== FONTS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function fetchWithin(req, ms, opts) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  return fetch(req, {...opts, signal: ctl.signal}).finally(() => clearTimeout(t));
}

async function networkFirst(key) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetchWithin(key, 3000, {cache: 'no-cache'});
    if (res.ok) { await cache.put(key, res.clone()); return res; }
    return (await cache.match(key)) || res;
  } catch (err) {
    return (await cache.match(key)) || Response.error();
  }
}

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetchWithin(req, 4000);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch (err) { return Response.error(); }
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const scope = self.registration.scope;
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(cacheFirst(new Request(url.href, {mode: 'cors', credentials: 'omit'}), FONTS));
  } else if (url.href.startsWith(scope)) {
    if (e.request.mode === 'navigate') e.respondWith(networkFirst(scope));
    else if (url.pathname.includes('/sdk/')) e.respondWith(cacheFirst(e.request, CACHE));
    else e.respondWith(networkFirst(url.origin + url.pathname));
  }
});
