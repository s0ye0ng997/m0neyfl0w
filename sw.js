// Wonce 서비스 워커: 앱처럼 설치되고, 인터넷이 잠깐 끊겨도 화면이 열리게 합니다.
// - 페이지(HTML)는 항상 최신을 먼저 받아오고, 실패할 때만 저장해 둔 화면을 씁니다.
// - 글꼴·이미지 같은 파일은 저장해 둔 것을 바로 쓰고, 뒤에서 새로 받아 둡니다.
// - Supabase·카카오 같은 다른 주소, 영수증 인식(ocr/) 파일은 건드리지 않습니다.
const CACHE = 'm0neyfl0w-v21';
const SHELL = ['/', '/frame-guard.js', '/privacy.html', '/terms.html', '/legal.css', '/supabase-2.118.0.js', '/site.webmanifest', '/favicon.svg', '/wonce-favicon-32.png', '/wonce-favicon-96.png', '/icon-192.png',
  '/Pretendard-Regular.subset.woff2', '/Pretendard-Medium.subset.woff2', '/Pretendard-SemiBold.subset.woff2',
  '/Pretendard-Bold.subset.woff2', '/Pretendard-ExtraBold.subset.woff2',
  '/top-banner.webp', '/top-banner-1000.webp', '/welcome-mascot.webp', '/bell.webp', '/goal-party.webp', '/mascot-v2.webp', '/mascot-receipt.webp', '/mascot-buy.webp', '/mascot-note.webp', '/mascot-key.webp', '/lv1.webp', '/lv2.webp', '/lv3.webp', '/lv4.webp', '/lv4-btn.webp', '/lv5.webp', '/dash-default.webp', '/dash-default-900.webp'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('m0neyfl0w-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/ocr/')) return;

  if (req.mode === 'navigate') {
    // 로그인 후 돌아오는 주소(?code=…)도 그대로 서버에서 받아옵니다.
    // 브라우저가 10분간 저장해 둔 예전 페이지 대신 항상 서버의 최신 페이지를 받아요(끊겼을 땐 아래에서 저장본 사용).
    event.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.ok && url.pathname === '/' && !url.search) caches.open(CACHE).then(c => c.put('/', res.clone()));
      return res;
    }).catch(() => caches.match(url.pathname.startsWith('/admin') || url.pathname.endsWith('.html') ? req : '/').then(r => r || Response.error())));
    return;
  }

  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req);
    const fresh = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; });
    if (cached) { event.waitUntil(fresh.catch(() => {})); return cached; }
    return fresh;
  }));
});

// ── 푸시 알림: 기록 리마인더·월급날·결제일 (설정 탭 ‘🔔 알림’에서 켜요, 서버: supabase/push.sql) ──
// 문구에는 금액·분류가 없어요. 알림을 누르면 열려 있는 Wonce 창으로 가거나 새로 열어요.
self.addEventListener('push', event => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { body: event.data ? event.data.text() : '' }; }
  const title = String(msg.title || 'Wonce').slice(0, 80);
  event.waitUntil(self.registration.showNotification(title, {
    body: String(msg.body || '').slice(0, 200),
    tag: String(msg.tag || 'm0neyfl0w'),
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    lang: 'ko',
    data: { url: '/' }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list.find(c => new URL(c.url).origin === location.origin);
    if (win) return win.focus();
    return self.clients.openWindow('/');
  }));
});
