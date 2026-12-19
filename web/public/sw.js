// Network-only service worker: makes the app installable; Firestore keeps its own offline cache.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sanchay</title>' +
    '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0E4DA4;color:#fff;font:15px system-ui;text-align:center">' +
    '<div><b style="font-size:20px">Hare Krishna</b><p>You are offline. Connect to the internet and try again.</p></div></body>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
