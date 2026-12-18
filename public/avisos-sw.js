// Muestra las notificaciones de la app (fichas técnicas nuevas) en Windows, celular y tablet.
// No guarda nada en caché: solo sirve para mostrar el aviso y abrir la ficha al tocarlo.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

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
