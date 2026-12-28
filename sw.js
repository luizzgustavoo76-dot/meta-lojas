// Service worker: permite instalar o site como app e mostra o aviso da meta do dia.
// Não guarda dados da loja no aparelho: tudo é buscado na internet a cada uso.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
/* aviso da meta do dia: chega do servidor de manhã, com título e texto prontos (só números do setor de quem recebe) */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Meta do dia', {
    body: d.corpo || 'Abra o Metas para ver a meta de hoje.',
    icon: 'icon-192.png', badge: 'icon-192.png', tag: 'meta-do-dia', renotify: true, data: { url: d.url || './#hoje' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if ('focus' in c) { c.navigate && c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
