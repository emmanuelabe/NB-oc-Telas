'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { TALLAS_CORTE } from '@/lib/corte';
import { editarTallasAction } from '@/modules/ordenes-trabajo/actions';

/**
 * Editor de las tallas de la ficha técnica, con las mismas columnas de la ficha: se escribe la proporción de
 * cada talla y la que quede vacía no va. tallas, insumos y deExcel: datosEditorTallas (lib/ficha).
 */
export default function EditarTallas({ ordenId, tallas, insumos, deExcel }) {
  // null = cerrado. Las filas guardan cómo estaba cada talla al abrir, para no pisar un cambio de otro.
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState('');
  const [guardado, setGuardado] = useState(false);
  const [enviando, iniciar] = useTransition();

  useEffect(() => {
    if (!guardado) return undefined;
    const t = setTimeout(() => setGuardado(false), 5000);
    return () => clearTimeout(t);
  }, [guardado]);

  const abrir = () => {
    setError('');
    setGuardado(false);
    setFilas(tallas.map((t) => ({ talla: t.talla, antes: t.proporcion, proporcion: t.proporcion })));
  };

  if (!filas) {
    return (
      <div className="editar-tallas-abrir no-imprimir">
        <button type="button" className="secundario" onClick={abrir}>✎ Editar tallas</button>
        {guardado && <span className="nota" role="status">✓ Tallas guardadas</span>}
      </div>
    );
  }

  const cambiar = (i, proporcion) => setFilas(filas.map((f, j) => (j === i ? { ...f, proporcion } : f)));
  const cambios = filas.map((f) => ({ ...f, proporcion: f.proporcion.trim() })).filter((f) => f.proporcion !== f.antes);
  const porAgregar = TALLAS_CORTE.filter((t) => !filas.some((f) => f.talla === t));
  // Tallas que ahora sí van, pero sin medida en un insumo que la lleva por talla (ej. el elástico).
  const nuevas = cambios.filter((c) => !c.antes && c.proporcion).map((c) => c.talla);
  const faltanMedidas = insumos
    .map((i) => ({ insumo: i.insumo, tallas: nuevas.filter((t) => !i.conMedida.includes(t)) }))
    .filter((i) => i.tallas.length);

  const guardar = (e) => {
    e.preventDefault();
    setError('');
    iniciar(async () => {
      try {
        const r = await editarTallasAction(ordenId, cambios);
        if (r?.ok) {
          setFilas(null);
          setGuardado(true);
        } else setError(r?.error ?? 'No se pudieron guardar las tallas');
      } catch {
        setError('No se pudieron guardar las tallas. Revisa la conexión y vuelve a intentar.');
      }
    });
  };

  return (
    <form className="editar-tallas no-imprimir" onSubmit={guardar}>
      <h3>Editar tallas</h3>
      <p className="nota">
        Escribe la proporción de cada talla; la que dejes vacía no va.
        {deExcel && ' Si Diseño vuelve a guardar el Excel, quedan las tallas del Excel.'}
      </p>
      <div className="editar-tallas-filas">
        {filas.map((f, i) => (
          <label key={f.talla} className={f.proporcion.trim() !== f.antes ? 'cambiada' : undefined}>
            <span>{f.talla}</span>
            <input value={f.proporcion} maxLength={60} autoComplete="off" disabled={enviando} onChange={(e) => cambiar(i, e.target.value)} />
            <small>{f.proporcion.trim() !== f.antes ? `Antes: ${f.antes || 'vacía'}` : ' '}</small>
          </label>
        ))}
        {porAgregar.length > 0 && (
          <label>
            <span>Otra talla</span>
            <select value="" disabled={enviando} onChange={(e) => setFilas([...filas, { talla: e.target.value, antes: '', proporcion: '' }])}>
              <option value="">+ Agregar</option>
              {porAgregar.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        )}
      </div>
      {faltanMedidas.length > 0 && (
        <p className="nota" role="status">
          Falta la medida de {faltanMedidas.map((i) => `${i.insumo} en ${i.tallas.join(', ')}`).join('; ')}. Guarda las tallas y escríbela en{' '}
          <Link href={`/corte/trabajo/${ordenId}/editar`}>Editar ficha</Link>.
        </p>
      )}
      {error && <div className="alerta error" role="alert">{error}</div>}
      <div className="acciones-fila">
        <button type="submit" disabled={enviando || !cambios.length}>{enviando ? 'Guardando…' : 'Guardar tallas'}</button>
        <button type="button" className="secundario" disabled={enviando} onClick={() => setFilas(null)}>Cancelar</button>
      </div>
    </form>
  );
}
