// Lets the model use several CPU cores on GitHub Pages.
// Multi-core WebAssembly needs two security headers (COOP/COEP) that GitHub Pages does not send,
// so this small service worker adds them to this site's own files. Other sites' files pass through untouched.
if (typeof window === 'undefined') {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
  self.addEventListener('fetch', e => {
    const r = e.request;
    if (new URL(r.url).origin !== self.location.origin) return;
    if (r.cache === 'only-if-cached' && r.mode !== 'same-origin') return;
    e.respondWith(fetch(r).then(res => {
      if (res.status === 0) return res;
      const h = new Headers(res.headers);
      h.set('Cross-Origin-Embedder-Policy', 'credentialless');
      h.set('Cross-Origin-Opener-Policy', 'same-origin');
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
    }));
  });
} else if (!window.crossOriginIsolated && window.isSecureContext && 'serviceWorker' in navigator) {
  let tried = false; try { tried = sessionStorage.getItem('coiReload') === '1'; } catch (e) { /* storage blocked */ }
  navigator.serviceWorker.register(document.currentScript.src).then(reg => {
    const reload = () => { if (tried) return; try { sessionStorage.setItem('coiReload', '1'); } catch (e) { /* ignore */ } location.reload(); };
    if (reg.active && !navigator.serviceWorker.controller) reload();
    reg.addEventListener('updatefound', () => { const w = reg.installing; w && w.addEventListener('statechange', () => { if (w.state === 'activated') reload(); }); });
  }).catch(err => console.warn('Multi-core helper not available:', err));
}
