'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatoMoneda } from '@/lib/formato';
import { calcularSubtotal, redondear } from '@/lib/reglas';
import CampoNumero from '@/components/CampoNumero';

/** Datos pequeños de una orden pendiente: fecha de llegada, observaciones, metros y precio de cada tela. */
export default function EditarOrdenForm({ orden, guardar }) {
  const router = useRouter();
  const [enviando, iniciarTransicion] = useTransition();
  const [fechaProgramada, setFechaProgramada] = useState(orden.fechaEsperada ?? '');
  const [observaciones, setObservaciones] = useState(orden.observaciones ?? '');
  const [telas, setTelas] = useState(() =>
    orden.telas.map((t) => ({ ...t, metraje: String(t.metraje), precioUnitario: String(t.precioUnitario) })),
  );
  const [errores, setErrores] = useState([]);
  const alertaRef = useRef(null);

  useEffect(() => {
    if (errores.length) alertaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [errores]);

  const actualizar = (id, campo, valor) => setTelas((ts) => ts.map((t) => (t.id === id ? { ...t, [campo]: valor } : t)));
  const total = redondear(telas.reduce((s, t) => s + calcularSubtotal(t.metraje, t.precioUnitario), 0));

  function enviar(evento) {
    evento.preventDefault();
    setErrores([]);
    iniciarTransicion(async () => {
      const respuesta = await guardar({
        fechaProgramada,
        observaciones,
        lineas: telas.map(({ id, metraje, precioUnitario }) => ({ id, metraje, precioUnitario })),
      });
      if (respuesta?.ok) {
        router.push(`/ordenes/${orden.id}?editada=1`);
        router.refresh();
      } else {
        setErrores(respuesta?.errores ?? ['Ocurrió un error inesperado']);
      }
    });
  }

  return (
    <form onSubmit={enviar}>
      {errores.length > 0 && (
        <div className="alerta error" ref={alertaRef}>
          <strong>Revisa lo siguiente:</strong>
          <ul>{errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <div className="tarjeta">
        <div className="rejilla">
          <div>
            <label>Proveedor</label>
            <div>{orden.proveedor}</div>
          </div>
          <div>
            <label>Fecha de la orden</label>
            <div>{orden.fecha}</div>
          </div>
          <div className="campo">
            <label htmlFor="fechaProgramada">¿Cuándo debe llegar? <span className="opcional">(opcional)</span></label>
            <input id="fechaProgramada" type="date" min={orden.fecha} value={fechaProgramada} onChange={(e) => setFechaProgramada(e.target.value)} />
          </div>
        </div>
        <div className="campo">
          <label htmlFor="observaciones">Observaciones (opcional)</label>
          <textarea id="observaciones" rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} maxLength={1000} />
        </div>
      </div>

      {telas.map((t) => (
        <div className="tarjeta" key={t.id}>
          <h2 style={{ marginTop: 0 }}>{t.referencia} <span className="nota">{t.nombre}</span></h2>
          <div className="rejilla">
            <div className="campo">
              <label htmlFor={`metraje-${t.id}`}>Metraje (m) *</label>
              <CampoNumero id={`metraje-${t.id}`} min="0.01" value={t.metraje} alCambiar={(v) => actualizar(t.id, 'metraje', v)} required />
            </div>
            <div className="campo">
              <label htmlFor={`precio-${t.id}`}>Precio por metro *</label>
              <CampoNumero id={`precio-${t.id}`} min="0" value={t.precioUnitario} alCambiar={(v) => actualizar(t.id, 'precioUnitario', v)} required />
            </div>
            <div>
              <label>Subtotal</label>
              <div>{formatoMoneda(calcularSubtotal(t.metraje, t.precioUnitario))}</div>
            </div>
          </div>
        </div>
      ))}

      <div className="tarjeta">
        <div className="resumen-final">
          <span>{telas.length} tela{telas.length === 1 ? '' : 's'}</span>
          <span>Valor total a pagar: <strong>{formatoMoneda(total)}</strong></span>
        </div>
        <button type="submit" className="grande" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar cambios'}</button>
      </div>
    </form>
  );
}
