/* 頭痛ダイアリー Service Worker
   方針：いつもネットワーク優先（最新の index.html を取りに行く）。
         電波がないときだけ、前回取得したものを表示する。
   データは localStorage にあり、この SW は記録をどこにも送りません。 */
const CACHE = 'headache-diary-v2';
// 必ず要るもの（1つでも取れなければ登録しない）と、なくても動くもの（画像）に分ける
const CORE = ['./', './index.html', './manifest.json'];
const EXTRA = ['./icon.svg', './icon-192.png', './icon-512.png', './icon-180.png', './logo.png', './chara-koala.jpg', './chara-doctor.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(CORE).then(() => Promise.all(EXTRA.map(u => c.add(u).catch(() => null)))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
