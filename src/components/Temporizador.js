'use client';

import { useEffect, useState } from 'react';
import { formatoDuracion, segundosTemporizador } from '@/lib/corte';

/**
 * Temporizador (cronómetro) del corte: botón para iniciar y parar. Guarda el tiempo acumulado y,
 * mientras corre, desde cuándo; así sigue contando aunque se cierre la página.
 * - Controlado: `valor = { tiempoSegundos, cronometroDesde }` y `onCambio(nuevoValor)`.
 * - O con `onAccion('iniciar' | 'parar' | 'reiniciar')` para guardarlo directo en el servidor.
 */
export default function Temporizador({ valor, onCambio, onAccion, ocupado = false }) {
  const { tiempoSegundos = 0, cronometroDesde = null } = valor ?? {};
  const corriendo = Boolean(cronometroDesde);
  // Se actualiza cada segundo mientras corre. Empieza en 0 para que servidor y navegador coincidan.
  const [ahora, setAhora] = useState(0);
  useEffect(() => {
    setAhora(Date.now());
    if (!corriendo) return undefined;
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [corriendo]);
  const segundos = ahora ? segundosTemporizador(tiempoSegundos, cronometroDesde, ahora) : tiempoSegundos;

  const iniciar = () =>
    onAccion ? onAccion('iniciar') : onCambio({ tiempoSegundos, cronometroDesde: new Date().toISOString() });
  const parar = () =>
    onAccion ? onAccion('parar') : onCambio({ tiempoSegundos: segundosTemporizador(tiempoSegundos, cronometroDesde), cronometroDesde: null });
  const reiniciar = () => {
    if (!window.confirm('¿Poner el temporizador en cero?')) return;
    if (onAccion) onAccion('reiniciar');
    else onCambio({ tiempoSegundos: 0, cronometroDesde: null });
  };

  return (
    <div className={`temporizador ${corriendo ? 'corriendo' : ''}`}>
      <div className="temporizador-tiempo" aria-live="polite">{formatoDuracion(segundos)}</div>
      <div className="temporizador-estado nota">
        {corriendo ? 'Corriendo…' : segundos > 0 ? 'En pausa' : 'Sin iniciar'}
      </div>
      <div className="temporizador-botones no-imprimir">
        {corriendo ? (
          <button type="button" className="peligro" onClick={parar} disabled={ocupado}>⏸ Parar</button>
        ) : (
          <button type="button" onClick={iniciar} disabled={ocupado}>▶ {segundos > 0 ? 'Continuar' : 'Iniciar'}</button>
        )}
        {segundos > 0 && !corriendo && (
          <button type="button" className="secundario pequeno" onClick={reiniciar} disabled={ocupado}>Reiniciar</button>
        )}
      </div>
    </div>
  );
}
