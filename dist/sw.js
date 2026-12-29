'use strict';

// このサイトの静的ファイルだけを保存する。作品と資料は対象外。
const base = self.registration.scope;
const prefix = 'palette-classic:' + base + ':';
const cacheName = prefix + 'v3';
const urls = ['index.html', 'style.css','resize.css','resize.js','icons.js','app.js','viewers.js','viewers.css','view.js','files.js','moon.webp','brush.js','manifest.webmanifest', 'icon.svg',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png','preferences.js','preferences.css',
  'tools.css','tools.js','effects.js','shapes.js','theme.css','filters.css','filters.js','filter-dialog.js'
].map(file => new URL(file, base).href);

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(urls.map(url => new Request(url, { cache: 'reload' })));
  // すべてのタブで旧版を閉じた後に切り替える。編集中に強制再読み込みしない。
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

  // この版の一式を使い、端末でキャッシュが消えた場合だけ再取得する。
  event.respondWith((async () => {
    const cached = await caches.match(key, { cacheName }).catch(() => null);
    if (cached) return cached;
    const response = await fetch(key, { cache: 'no-cache' });
    if (response.ok && !response.redirected) {
      try {
        const cache = await caches.open(cacheName);
        await cache.put(key, response.clone());
      } catch { /* 保存容量が足りないときもオンラインでは開けるようにする。 */ }
    }
    return response;
  })());
});
