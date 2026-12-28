'use strict';

// This cache contains only public code and artwork. Private data stays in
// the signed-in user's store. A subdirectory install owns only its own caches.
const scope = self.registration.scope;
const prefix = 'conference-planner:' + scope + ':';
const cacheName = prefix + 'v36';
const shell = new Set([
  'index.html', 'info.html', 'app.css', 'assistant.css', 'explore.css', 'explore.js', 'nearby.js', 'config.js', 'psb.js', 'store.js',
  'expenses.css', 'funding.js', 'expenses.js', 'expense-report.js', 'receipt-zip.js', 'expense-xlsx.js', 'expense-pdf.js',
  'core.js', 'timeline.js', 'timeline-zoom.js', 'timeline-view.js', 'timeline.css', 'assistant.js', 'community.css', 'community.js', 'insights.css', 'insights.js', 'interest-editor.css', 'cv-input.js', 'interest-editor.js', 'for-you.js', 'app.js', 'install.js', 'app.webmanifest',
  'favicon-16.png', 'favicon-32.png', 'favicon-48.png', 'attendee-tab.svg', 'apple-touch-icon.png',
  'planner-192.png', 'planner-512.png', 'planner-maskable-512.png', 'planner-maskable-1024.png',
  'coast.svg', 'alpine.svg', 'dunes.svg', 'blossom.svg', 'skyline.svg', 'aurora.svg', 'pass.svg', 'mark.svg'
].map(path => new URL(path, scope).href));

// Keep these exact module URLs in sync with store.js. In particular, no
// account requests, API responses, or dynamically selected URLs are cached.
const sdk = new Set(['app', 'auth', 'firestore', 'storage', 'functions', 'app-check']
  .map(name => 'https://www.gstatic.com/firebasejs/13.5.1/firebase-' + name + '.js'));

async function refresh(url) {
  // Always construct a clean request without cookies, referrers or user headers.
  const response = await fetch(url, {
    mode: sdk.has(url) ? 'cors' : 'same-origin', credentials: 'omit',
    referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-cache'
  });
  if (response.status !== 200 || response.redirected) {
    throw new Error('Public planner asset unavailable');
  }
  if (/\b(private|no-store)\b/i.test(response.headers.get('Cache-Control') || '')) return response;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(url, response.clone());
  } catch {
    // A full disk or disabled cache must not prevent online use.
  }
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await Promise.all(Array.from(shell, refresh));
    // Cloud SDKs can be unreachable on a restricted network.
    await Promise.allSettled(Array.from(sdk, refresh));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function asset(url) {
  const cached = () => caches.match(url, {cacheName}).catch(() => null);
  if (sdk.has(url)) return (await cached()) || refresh(url);
  // Check for GitHub Pages updates whenever the network is available.
  try {
    return await refresh(url);
  } catch (error) {
    const saved = await cached();
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('authorization') ||
      request.headers.has('range')) return;
  const url = request.url === scope ? new URL('index.html', scope).href : request.url;
  if (shell.has(url) || sdk.has(url)) event.respondWith(asset(url));
});
