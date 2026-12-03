import { ESTADOS_ORDEN, formatoFechaHora } from '@/lib/formato';
import Justificacion from './Justificacion';

/**
 * Etiqueta del estado con la fecha y hora del último movimiento y quién lo hizo.
 * Si se pide, muestra también la justificación.
 */
export default function EtiquetaEstado({ estado, movimiento, conJustificacion = false }) {
  return (
    <div className="etiqueta-estado">
      <span className={`etiqueta ${estado}`}>{ESTADOS_ORDEN[estado] ?? estado}</span>
      {movimiento && (
        <div className="nota">
          {formatoFechaHora(movimiento.fecha)} · {movimiento.usuario}
        </div>
      )}
      {conJustificacion && <Justificacion texto={movimiento?.justificacion} compacta />}
    </div>
  );
}
