/* Enhanced service worker: precache shell + runtime cache for JSON + offline fallback */
const CACHE_NAME = 'exam-prep-shell-v2';
const RUNTIME = 'exam-prep-runtime-v1';
const OFFLINE_URL = './offline.html';

// Core app shell (add more JSON files as desired or rely on runtime)
const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './metadata.json',
  './manifest.webmanifest',
  OFFLINE_URL
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => ![CACHE_NAME, RUNTIME].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// Network-first for JSON (so new questions arrive), fallback to cache
async function handleJSON(request){
  try {
    const fresh = await fetch(request);
    const cache = await caches.open(RUNTIME);
    cache.put(request, fresh.clone());
    return fresh;
  } catch (e) {
    const cache = await caches.open(RUNTIME);
    const cached = await cache.match(request);
    if (cached) return cached;
    throw e;
  }
}

// Cache-first for everything else (shell assets)
async function handleAsset(request){
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const resp = await fetch(request);
  cache.put(request, resp.clone());
  return resp;
}

// For navigation requests (HTML pages), use network-first with offline fallback
async function handleNavigation(request){
  try {
    const network = await fetch(request);
    // Optionally: cache updated index/offline pages
    const cache = await caches.open(CACHE_NAME);
    cache.put(request, network.clone());
    return network;
  } catch (e) {
    // Return precached offline page
    const cache = await caches.open(CACHE_NAME);
    const offline = await cache.match(OFFLINE_URL);
    if (offline) return offline;
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Detect navigation (mode === navigate) or HTML request
  if (event.request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (url.origin === location.origin && url.pathname.endsWith('.json')) {
    event.respondWith(handleJSON(request));
  } else if (url.origin === location.origin) {
    event.respondWith(handleAsset(request));
  }
});

// Handle prewarm message to fetch & cache listed JSON files
self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || msg.type !== 'PREWARM' || !Array.isArray(msg.files)) return;
  caches.open(RUNTIME).then(cache => {
    msg.files.forEach(f => {
      fetch(f).then(resp => { if (resp.ok) cache.put(f, resp.clone()); }).catch(()=>{});
    });
  });
});
