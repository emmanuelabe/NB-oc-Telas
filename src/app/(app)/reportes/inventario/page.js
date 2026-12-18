import { requerirRol } from '@/lib/auth';
import { formatoMoneda, formatoNumero } from '@/lib/formato';
import { reporteInventario, MATERIALES, ROLES_CON_PRECIOS } from '@/modules/movimientos-tela/service';

export const metadata = { title: 'Inventario de telas · Nauty Blue' };

/**
 * Valor del inventario de telas sin QR (lo que venía del Drive y sus movimientos): por material
 * (plano, punto, índigo) y por año del lote, como las hojas RESUMEN GENERAL y ANTIGÜEDAD TELAS.
 */
export default async function ReporteInventarioPage() {
  await requerirRol(...ROLES_CON_PRECIOS);
  const { porMaterial, porAnio, total } = await reporteInventario();

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Valor del inventario de telas</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Metros y valor de la tela sin QR (la que venía del Drive), por tejido y por antigüedad del lote. Los rollos con QR
            se ven rollo por rollo en Inventario Telas.
          </p>
        </div>
      </div>

      <div className="tarjeta">
        <div className="cifras-inventario">
          <div className="cifra"><span className="nota">Metros en bodega</span><strong>{formatoNumero(total.metros)} m</strong></div>
          <div className="cifra"><span className="nota">Valor del inventario</span><strong>{formatoMoneda(total.valor)}</strong></div>
          <div className="cifra"><span className="nota">Telas con saldo</span><strong>{formatoNumero(total.telasConSaldo)}</strong></div>
        </div>
      </div>

      <h2>Por tejido</h2>
      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        <table className="tabla-apilable">
          <thead>
            <tr><th>Tejido</th><th className="num">Metros</th><th className="num">Valor</th></tr>
          </thead>
          <tbody>
            {porMaterial.map((f) => (
              <tr key={f.material}>
                <td data-label="Tejido" className="celda-titulo">{MATERIALES[f.material] ?? 'Sin tejido'}</td>
                <td data-label="Metros" className="num">{formatoNumero(f.metros)}</td>
                <td data-label="Valor" className="num">{formatoMoneda(f.valor)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td>Total</td><td className="num">{formatoNumero(total.metros)}</td><td className="num">{formatoMoneda(total.valor)}</td></tr>
          </tfoot>
        </table>
      </div>

      <h2>Antigüedad (año del lote)</h2>
      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        <table className="tabla-apilable">
          <thead>
            <tr><th>Año</th><th className="num">Metros</th><th className="num">%</th><th className="num">Valor</th></tr>
          </thead>
          <tbody>
            {porAnio.map((f) => (
              <tr key={f.anio ?? 'sin'}>
                <td data-label="Año" className="celda-titulo">{f.anio ?? 'Sin año'}</td>
                <td data-label="Metros" className="num">{formatoNumero(f.metros)}</td>
                <td data-label="%" className="num">{formatoNumero(f.porcentaje)}</td>
                <td data-label="Valor" className="num">{formatoMoneda(f.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
