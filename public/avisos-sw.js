// Muestra las notificaciones de la app (fichas técnicas nuevas) en Windows, celular y tablet.
// No guarda nada en caché: solo sirve para mostrar el aviso y abrir la ficha al tocarlo.
// También recibe las notificaciones push del servidor, que llegan aunque la app esté cerrada.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { cuerpo: e.data?.text() };
  }
  e.waitUntil(
    self.registration.showNotification(d.titulo || 'Ficha técnica nueva', {
      body: d.cuerpo || '',
      tag: d.tag || 'ficha-nueva',
      icon: '/marca/logo-cuadrado.png',
      badge: '/marca/logo-cuadrado.png',
      data: { url: d.url || '/corte/trabajo' },
      vibrate: [300, 150, 300],
      requireInteraction: true,
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/corte/trabajo', self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => v.url.startsWith(self.location.origin));
      if (abierta) return abierta.focus().then((v) => (v || abierta).navigate?.(url) ?? null).catch(() => self.clients.openWindow(url));
      return self.clients.openWindow(url);
    }),
  );
});
