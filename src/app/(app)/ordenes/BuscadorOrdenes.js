'use client';

import { useState } from 'react';
import Link from 'next/link';

const TIPOS_BUSQUEDA = {
  compra: 'Fecha de compra (cuando se hizo la orden)',
  llegada: 'Fecha de llegada (programada)',
  referencia: 'Referencia de tela',
  proveedor: 'Proveedor',
};

/** Buscador: primero se escoge cómo buscar y luego aparecen solo los campos de esa búsqueda. */
export default function BuscadorOrdenes({ proveedores, inicial }) {
  const [tipo, setTipo] = useState(inicial.tipo || 'compra');
  const hayFiltros = Boolean(inicial.tipo);
  const esFecha = tipo === 'compra' || tipo === 'llegada';

  return (
    <form className="tarjeta" method="get">
      <div className="filtros">
        <div className="campo" style={{ minWidth: 300 }}>
          <label htmlFor="tipo">¿Cómo deseas buscar tu orden de compra?</label>
          <select id="tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {Object.entries(TIPOS_BUSQUEDA).map(([valor, texto]) => (
              <option key={valor} value={valor}>{texto}</option>
            ))}
          </select>
        </div>

        {esFecha && (
          <>
            <div className="campo">
              <label htmlFor="desde">Desde</label>
              <input id="desde" name="desde" type="date" key={`desde-${tipo}`}
                defaultValue={inicial.tipo === tipo ? inicial.desde : ''} />
            </div>
            <div className="campo">
              <label htmlFor="hasta">Hasta</label>
              <input id="hasta" name="hasta" type="date" key={`hasta-${tipo}`}
                defaultValue={inicial.tipo === tipo ? inicial.hasta : ''} />
            </div>
          </>
        )}

        {tipo === 'referencia' && (
          <div className="campo">
            <label htmlFor="referencia">Referencia</label>
            <input id="referencia" name="referencia" placeholder="Ej.: ALP-ROJA" defaultValue={inicial.referencia} required />
          </div>
        )}

        {tipo === 'proveedor' && (
          <div className="campo" style={{ minWidth: 240 }}>
            <label htmlFor="proveedor">Proveedor</label>
            <select id="proveedor" name="proveedor" defaultValue={inicial.proveedorId ?? ''} required>
              <option value="">Selecciona…</option>
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}{p.activo ? '' : ' (inactivo)'}</option>
              ))}
            </select>
          </div>
        )}

        <button type="submit">Buscar</button>
        {hayFiltros && <Link href="/ordenes" className="boton secundario">Ver todas</Link>}
      </div>
      {esFecha && <p className="nota" style={{ margin: '.5rem 0 0' }}>Puedes llenar solo &quot;Desde&quot;, solo &quot;Hasta&quot; o ambos.</p>}
    </form>
  );
}
