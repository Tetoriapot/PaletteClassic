'use strict';

// このサイトの静的ファイルだけを保存する。作品と資料は対象外。
const base = self.registration.scope;
const prefix = 'palette-classic:' + base + ':';
const cacheName = prefix + 'v2';
const urls = ['index.html', 'style.css','resize.css','resize.js','icons.js','app.js','viewers.js','viewers.css','view.js','files.js','moon.webp','brush.js','manifest.webmanifest', 'icon.svg',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'
].map(file => new URL(file, base).href);

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(urls.map(url => new Request(url, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
    .map(name => caches.delete(name)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const address = new URL(event.request.url);
  address.search = '';
  address.hash = '';
  const key = address.href === base ? urls[0] : address.href;
  if (!urls.includes(key)) return;

  // オンライン時は最新版を優先。通信障害時とオフライン時は保存済みの版を使う。
  event.respondWith((async () => {
    let response;
    try {
      response = await fetch(event.request, { cache: 'no-cache' });
      if (response.ok && !response.redirected) {
        const cache = await caches.open(cacheName);
        await cache.put(key, response.clone());
        return response;
      }
    } catch (_) {
      if (response && response.ok) return response;
    }
    return (await caches.match(key, { cacheName })) || response || Response.error();
  })());
});
