// Excel de "Qué comprar": telas, insumos y consumo promedio por referencia.
import { fechaHoy, formatoFechaHora } from '@/lib/formato';
import { MONEDA, METROS } from './comun';
import { nuevoLibro, agregarHoja, bufferDeLibro } from './excel';

const NOMBRE = 'Qué comprar';

export async function excelConsumo(d) {
  const { libro, logo } = await nuevoLibro(NOMBRE, `Compra ${d.periodo.nombre.toLowerCase()} según el consumo`);
  const comun = { logo, nombreReporte: NOMBRE, datosTxt: `Compra ${d.periodo.nombre.toLowerCase()}: lo gastado en ${d.periodo.texto} y lo que piden ${d.abiertas} órdenes abiertas`, notaTxt: `Generado el ${formatoFechaHora(new Date())}` };
  agregarHoja(libro, {
    ...comun, nombre: 'Telas', titulo: 'Telas', contenidoTxt: 'Hoja 1 de 3 · Telas: lo mayor entre lo gastado y lo que piden las órdenes, menos bodega y en camino',
    columnas: [
      { clave: 'proveedor', titulo: 'Proveedor de la última compra', ancho: 18 },
      { clave: 'tela', titulo: 'Tela', ancho: 20 },
      { clave: 'color', titulo: 'Color', ancho: 12 },
      { clave: 'nota', titulo: 'Nota', ancho: 18, valor: (f) => [f.desactivada ? 'Desactivada' : '', f.repartida ? 'Prendas repartidas por igual entre sus colores' : ''].filter(Boolean).join('. ') },
      { clave: 'gastado', titulo: 'Se gastó (m)', ancho: 10, formato: METROS },
      { clave: 'piden', titulo: 'Piden las órdenes (m)', ancho: 10, formato: METROS },
      { clave: 'bodega', titulo: 'En bodega (m)', ancho: 10, formato: METROS },
      { clave: 'porLlegar', titulo: 'En camino (m)', ancho: 10, formato: METROS },
      { clave: 'comprar', titulo: 'Comprar (m)', ancho: 10, formato: METROS },
      { clave: 'precio', titulo: 'Último precio por metro', ancho: 10, formato: MONEDA },
      { clave: 'valor', titulo: 'Valor estimado', ancho: 13, formato: MONEDA },
    ],
    filas: [...d.telas].sort((a, b) => (b.comprar > 0) - (a.comprar > 0) || a.proveedor.localeCompare(b.proveedor, 'es')),
    totales: { comprar: d.telas.reduce((s, t) => s + t.comprar, 0), valor: d.telas.reduce((s, t) => s + (t.valor ?? 0), 0) },
  });
  agregarHoja(libro, {
    ...comun, nombre: 'Insumos', titulo: 'Insumos', contenidoTxt: 'Hoja 2 de 3 · Insumos (la app no lleva su inventario: falta restar lo guardado)',
    columnas: [
      { clave: 'insumo', titulo: 'Insumo', ancho: 38 },
      { clave: 'unidad', titulo: 'Unidad', ancho: 9 },
      { clave: 'gastado', titulo: 'Se gastó', ancho: 12, formato: METROS },
      { clave: 'piden', titulo: 'Piden las órdenes', ancho: 12, formato: METROS },
      { clave: 'pedir', titulo: 'Se necesita', ancho: 12, formato: METROS },
      { clave: 'sinCantidad', titulo: 'Fichas sin cantidad', ancho: 20, valor: (f) => f.sinCantidad.join(', ') },
    ],
    filas: d.insumos,
  });
  agregarHoja(libro, {
    ...comun, nombre: 'Por referencia', titulo: 'Consumo por referencia', contenidoTxt: 'Hoja 3 de 3 · Consumo promedio por prenda de cada referencia',
    columnas: [
      { clave: 'referencia', titulo: 'Referencia', ancho: 14 },
      { clave: 'descripcion', titulo: 'Descripción', ancho: 32 },
      { clave: 'tela', titulo: 'Tela', ancho: 24 },
      { clave: 'real', titulo: 'Promedio real (m)', ancho: 11, formato: '0.000' },
      { clave: 'teorico', titulo: 'El de la ficha (m)', ancho: 11, formato: '0.000' },
      { clave: 'prendas', titulo: 'Prendas cortadas', ancho: 10, formato: '#,##0' },
    ],
    filas: d.referencias.flatMap((r) => r.telas.map((t) => ({ ...r, ...t }))),
  });
  return bufferDeLibro(libro);
}

export const nombreConsumo = (clave) => `que-comprar-${clave}-${fechaHoy()}.xlsx`;
