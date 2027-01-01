// 앱 파일을 기기에 저장해 두어 인터넷 없이도 열리게 한다.
// 앱 파일을 고쳐서 다시 올릴 때는 아래 숫자를 하나 올린다.
const CACHE = 'diary-app-3';
const FILES = ['./', 'index.html', 'style.css', 'files.js', 'store.js', 'sync.js', 'editor.js', 'app.js',
  'manifest.webmanifest', 'gowun-regular.woff2', 'gowun-bold.woff2', 'hand.woff2', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('diary-app-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  }));
});
