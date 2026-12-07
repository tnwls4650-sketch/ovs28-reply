/* 홈 화면에 추가(앱처럼 열기)용. 캐시하지 않고 그대로 인터넷에서 받는다 — 일정이 늘 최신이도록. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
