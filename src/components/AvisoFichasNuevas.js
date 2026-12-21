'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Cada cuánto se revisa si llegó una ficha nueva (sin recargar la página).
const REVISAR_CADA_MS = 30 * 1000;
// Fichas que ya sonaron en este equipo (para no repetir el sonido al recargar).
const CLAVE_AVISADAS = 'nb_fichas_avisadas';
// La persona dijo "Ahora no" a las notificaciones en este equipo.
const CLAVE_SIN_NOTIFICACIONES = 'nb_fichas_sin_notificaciones';

const hora = (iso) =>
  new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });

function leerAvisadas() {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLAVE_AVISADAS) || '[]'));
  } catch {
    return new Set();
  }
}

function guardarAvisadas(set) {
  try {
    localStorage.setItem(CLAVE_AVISADAS, JSON.stringify([...set].slice(-200)));
  } catch {
    /* sin almacenamiento: puede volver a sonar al recargar */
  }
}

const hayNotificaciones = () => typeof window !== 'undefined' && 'Notification' in window && window.isSecureContext;

/** Campanita corta con el parlante del equipo (el navegador solo deja sonar después de un toque o clic). */
function sonar(audio) {
  const ctx = audio.current;
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime;
  [
    [880, 0],
    [1320, 0.18],
    [880, 0.5],
    [1320, 0.68],
  ].forEach(([frecuencia, desde]) => {
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frecuencia;
    vol.gain.setValueAtTime(0.0001, t0 + desde);
    vol.gain.exponentialRampToValueAtTime(0.35, t0 + desde + 0.02);
    vol.gain.exponentialRampToValueAtTime(0.0001, t0 + desde + 0.3);
    osc.connect(vol).connect(ctx.destination);
    osc.start(t0 + desde);
    osc.stop(t0 + desde + 0.32);
  });
}

/** Notificación del sistema (Windows, Android): sale aunque la app esté en otra pestaña o minimizada. */
async function notificar(fichas) {
  if (!hayNotificaciones() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => null);
  for (const f of fichas.slice(0, 5)) {
    const titulo = 'Ficha técnica nueva';
    const opciones = {
      body: `OP ${f.op} · Ref. ${f.referencia}`,
      tag: `ficha-${f.id}`,
      icon: '/marca/logo-cuadrado.png',
      badge: '/marca/logo-cuadrado.png',
      data: { url: `/corte/trabajo/${f.id}` },
      vibrate: [300, 150, 300],
      requireInteraction: true,
    };
    try {
      if (reg) await reg.showNotification(titulo, opciones);
      else {
        const n = new Notification(titulo, opciones);
        n.onclick = () => {
          window.focus();
          window.location.href = opciones.data.url;
        };
      }
    } catch {
      /* el navegador no dejó mostrarla: queda la franja de la app */
    }
  }
}

const deBase64 = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/**
 * Suscribe este equipo a las notificaciones push (llegan aunque la app esté cerrada) y se lo dice al
 * servidor. Se repite en cada carga: si otra persona entra en el mismo equipo, las recibe ella.
 */
async function suscribirPush() {
  if (!hayNotificaciones() || Notification.permission !== 'granted' || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const r = await fetch('/api/fichas-nuevas/push', { cache: 'no-store' });
      if (!r.ok) return;
      const { clavePublica } = await r.json();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deBase64(clavePublica) });
    }
    await fetch('/api/fichas-nuevas/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ suscripcion: sub.toJSON() }),
    });
  } catch {
    /* el navegador no tiene push (o no hay internet): quedan el aviso y el sonido con la app abierta */
  }
}

/**
 * Aviso arriba en las pantallas del apartado Corte, solo para el rol Cortes: fichas técnicas que llegaron
 * (de la carpeta FICHAS o montadas en la página) y que la persona aún no ha abierto.
 * Cuando llega una, suena, vibra (celular) y sale la notificación del sistema.
 * Se quita al abrir la ficha o al pulsar "Ya las vi".
 * Solo sale (y suena) dentro del apartado Corte: las rutas de `prefijos`.
 */
export default function AvisoFichasNuevas({ inicial = [], prefijos = ['/corte'] }) {
  const [fichas, setFichas] = useState(inicial);
  const [pedirPermiso, setPedirPermiso] = useState(false);
  const ruta = usePathname();
  const enCorte = prefijos.some((p) => ruta?.startsWith(p));
  const enCorteRef = useRef(enCorte);
  enCorteRef.current = enCorte;
  const ocupado = useRef(false);
  const audio = useRef(null);

  // Suena, vibra y notifica solo las fichas que aún no habían sonado en este equipo.
  const avisar = useCallback((lista) => {
    const avisadas = leerAvisadas();
    const nuevas = lista.filter((f) => !avisadas.has(f.id));
    if (!nuevas.length) return;
    nuevas.forEach((f) => avisadas.add(f.id));
    guardarAvisadas(avisadas);
    sonar(audio);
    try {
      navigator.vibrate?.([300, 150, 300]);
    } catch {
      /* sin vibración */
    }
    notificar(nuevas);
  }, []);

  const revisar = useCallback(
    async (opciones) => {
      // Fuera del apartado Corte no se revisa ni suena (lo que llegue se avisa al volver a Corte).
      if (ocupado.current || !enCorteRef.current) return;
      ocupado.current = true;
      try {
        const r = await fetch('/api/fichas-nuevas', { cache: 'no-store', ...opciones });
        if (r.ok) {
          const lista = (await r.json()).fichas ?? [];
          setFichas(lista);
          avisar(lista);
        }
      } catch {
        /* sin conexión: se vuelve a intentar en la próxima revisión */
      } finally {
        ocupado.current = false;
      }
    },
    [avisar],
  );

  // Prepara el sonido (al primer toque o clic), el servicio de notificaciones y la invitación a activarlas.
  useEffect(() => {
    const desbloquear = () => {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audio.current ??= new Ctx();
        if (audio.current.state === 'suspended') audio.current.resume();
      } catch {
        /* sin sonido */
      }
    };
    window.addEventListener('pointerdown', desbloquear);
    window.addEventListener('keydown', desbloquear);
    if (window.isSecureContext && 'serviceWorker' in navigator)
      navigator.serviceWorker
        .register('/avisos-sw.js')
        .then(() => suscribirPush())
        .catch(() => {});
    if (hayNotificaciones() && Notification.permission === 'default' && !localStorage.getItem(CLAVE_SIN_NOTIFICACIONES)) setPedirPermiso(true);
    return () => {
      window.removeEventListener('pointerdown', desbloquear);
      window.removeEventListener('keydown', desbloquear);
    };
  }, []);

  // Revisa cada 30 segundos, al volver a la pestaña y al cambiar de pantalla (al abrir una ficha se quita).
  useEffect(() => {
    const t = setInterval(() => revisar(), REVISAR_CADA_MS);
    const alVolver = () => document.visibilityState === 'visible' && revisar();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [revisar]);
  useEffect(() => {
    revisar();
  }, [ruta, revisar]);

  const activar = async () => {
    setPedirPermiso(false);
    const r = await Notification.requestPermission().catch(() => 'denied');
    if (r === 'granted') suscribirPush();
    else localStorage.setItem(CLAVE_SIN_NOTIFICACIONES, '1');
  };
  const ahoraNo = () => {
    setPedirPermiso(false);
    localStorage.setItem(CLAVE_SIN_NOTIFICACIONES, '1');
  };
  const yaLasVi = () => {
    const ids = fichas.map((f) => f.id);
    setFichas([]);
    revisar({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
  };

  const invitacion = pedirPermiso && (
    <div className="aviso-fichas-permiso">
      <span>🔔 Activa las notificaciones para que este equipo suene cuando llegue una ficha técnica nueva, aunque la app esté cerrada.</span>
      <button type="button" className="pequeno" onClick={activar}>
        Activar
      </button>
      <button type="button" className="secundario pequeno" onClick={ahoraNo}>
        Ahora no
      </button>
    </div>
  );

  if (!enCorte) return null;
  if (!fichas.length) return invitacion || null;
  return (
    <>
      {invitacion}
      <aside className="aviso-fichas" role="status" aria-label="Fichas técnicas nuevas">
        <div className="aviso-fichas-titulo">
          <span className="aviso-fichas-icono" aria-hidden="true">🔔</span>
          <strong>{fichas.length === 1 ? 'Llegó 1 ficha técnica nueva' : `Llegaron ${fichas.length} fichas técnicas nuevas`}</strong>
          <button type="button" className="secundario pequeno" onClick={yaLasVi}>
            Ya las vi
          </button>
        </div>
        <ul>
          {fichas.map((f) => (
            <li key={f.id}>
              <Link href={`/corte/trabajo/${f.id}`}>
                <strong>OP {f.op}</strong>
                <span>Ref. {f.referencia}</span>
                <span className="nota">{hora(f.creadoEn)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>
    </>
  );
}
