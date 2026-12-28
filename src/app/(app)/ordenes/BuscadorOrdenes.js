'use client';

import { useState } from 'react';
import Link from 'next/link';

const TIPOS_BUSQUEDA = {
  numero: 'Número de OC',
  compra: 'Fecha de compra (cuando se hizo la orden)',
  llegada: 'Fecha de llegada (cuando llegó o debe llegar)',
  referencia: 'Referencia o color de tela',
  proveedor: 'Proveedor',
};

/** Buscador: primero se escoge cómo buscar y luego aparece solo el campo de esa búsqueda. */
export default function BuscadorOrdenes({ proveedores, inicial }) {
  const [tipo, setTipo] = useState(inicial.tipo || '');
  const hayFiltros = Boolean(inicial.tipo);
  const esFecha = tipo === 'compra' || tipo === 'llegada';

  return (
    <form className="tarjeta" method="get">
      <div className="filtros">
        <div className="campo" style={{ minWidth: 300 }}>
          <label htmlFor="tipo">¿Cómo deseas buscar tu orden de compra?</label>
          <select id="tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} required>
            <option value="" disabled>Selecciona una forma de buscar</option>
            {Object.entries(TIPOS_BUSQUEDA).map(([valor, texto]) => (
              <option key={valor} value={valor}>{texto}</option>
            ))}
          </select>
        </div>

        {esFecha && (
          <div className="campo">
            <label htmlFor="fecha">Fecha</label>
            <input id="fecha" name="fecha" type="date" key={`fecha-${tipo}`}
              defaultValue={inicial.tipo === tipo ? inicial.desde : ''} required />
          </div>
        )}

        {tipo === 'numero' && (
          <div className="campo">
            <label htmlFor="numero">Número de OC</label>
            <input id="numero" name="numero" placeholder="Ej.: FAT-0001 o FAT" style={{ textTransform: 'uppercase' }}
              defaultValue={inicial.numero} required />
          </div>
        )}

        {tipo === 'referencia' && (
          <div className="campo">
            <label htmlFor="referencia">Referencia</label>
            <input id="referencia" name="referencia" placeholder="Ej.: JACQUARD o Azul" defaultValue={inicial.referencia} required />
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

        <button type="submit" disabled={!tipo}>Buscar</button>
        {hayFiltros && <Link href="/ordenes" className="boton secundario">Ver todas</Link>}
      </div>
    </form>
  );
}
