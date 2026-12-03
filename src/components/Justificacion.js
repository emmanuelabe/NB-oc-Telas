import { ESTADOS_ORDEN, formatoFechaHora } from '@/lib/formato';

/**
 * Recuadro destacado con la justificación de un movimiento del pedido.
 * - compacta: versión para tarjetas y tablas.
 * - completa: muestra título, estado, fecha, hora y usuario.
 */
export default function Justificacion({ texto, estado, fecha, usuario, compacta = false }) {
  if (!texto) return null;
  if (compacta) {
    return (
      <div className="justificacion-destacada compacta">
        <strong>Justificación:</strong> {texto}
      </div>
    );
  }
  return (
    <div className="justificacion-destacada">
      <div className="titulo">
        <strong>Justificación</strong>
        {estado && <span className={`etiqueta ${estado}`}>{ESTADOS_ORDEN[estado]}</span>}
      </div>
      <p>{texto}</p>
      {(fecha || usuario) && (
        <div className="nota">
          {fecha && formatoFechaHora(fecha)}
          {fecha && usuario && ' · '}
          {usuario}
        </div>
      )}
    </div>
  );
}
