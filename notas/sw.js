// Service worker mínimo: só para o Android deixar instalar "Notas CD" como app.
// Não guarda nada no aparelho: tudo vem da internet a cada uso.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
