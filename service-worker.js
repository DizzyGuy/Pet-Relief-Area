/* =====================================================================
   service-worker.js - lets the app open with poor or no phone signal
   ---------------------------------------------------------------------
   ★ Relief-area data lives in  data/relief-areas.json  (not here). ★

   How it works ("network first"):
     • When online, the app always asks the website for the newest
       files, so data changes show up on the next load.
     • Each answer is saved on the phone.
     • If there's no signal (or the website takes more than 4 seconds),
       the saved copy is used instead.
   Requests to other websites (maps, sources) are never touched.

   You only need to edit this file if you add new files the app must
   have offline: add them to PRECACHE below. Changing CACHE_NAME (for
   example to "-v2") clears every phone's saved copy on its next visit.
   ===================================================================== */

const CACHE_NAME = 'pet-relief-finder-v1';
const NETWORK_TIMEOUT_MS = 4000;

// Saved as soon as the app is first opened.
const PRECACHE = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/data.js',
  './js/geo.js',
  './js/rank.js',
  './data/relief-areas.json',
  './data/airports.json',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names
        .filter(name => name.startsWith('pet-relief-finder-') && name !== CACHE_NAME)
        .map(name => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // other websites: leave alone

  const isPage = request.mode === 'navigate';
  const cacheKey = url.origin + url.pathname; // ignores "?at=" test locations

  // Ask the website; "no-cache" makes sure an edited file isn't missed.
  const fromNetwork = fetch(request, isPage ? undefined : { cache: 'no-cache' });

  // Save good answers for later (cloned straight away, before the page reads them).
  event.waitUntil(fromNetwork.then(response => {
    if (!response.ok || response.type !== 'basic') return undefined;
    return saveCopy(cacheKey, response.clone(), url.pathname.endsWith('.json'));
  }).catch(() => undefined));

  event.respondWith(respond(fromNetwork, cacheKey, isPage, url));
});

// Data files are only saved if they read correctly. So if an edit to
// relief-areas.json has a typing mistake, phones keep the last good copy
// (and the app falls back to it) until the mistake is fixed.
async function saveCopy(cacheKey, response, mustBeValidJson) {
  if (mustBeValidJson) {
    try {
      JSON.parse(await response.clone().text());
    } catch (err) {
      return;
    }
  }
  const cache = await caches.open(CACHE_NAME);
  await cache.put(cacheKey, response);
}

async function respond(fromNetwork, cacheKey, isPage, url) {
  const timeout = new Promise(resolve => setTimeout(resolve, NETWORK_TIMEOUT_MS, 'timeout'));
  try {
    const winner = await Promise.race([fromNetwork, timeout]);
    if (winner !== 'timeout') return winner;
  } catch (err) {
    // No connection: use the saved copy below.
  }
  const cache = await caches.open(CACHE_NAME);
  let saved = await cache.match(cacheKey);
  if (!saved && isPage && /\/(index\.html)?$/.test(url.pathname)) {
    saved = await cache.match(new URL('./index.html', self.registration.scope).href);
  }
  return saved || fromNetwork; // nothing saved: keep waiting for the network
}
