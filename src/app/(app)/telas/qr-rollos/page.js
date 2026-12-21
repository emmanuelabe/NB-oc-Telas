import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { rollosRegistrados } from '@/modules/escaneos/service';
import { qrRolloSvg, qrSinOcSvg, barrasRolloSvg, barrasSinOcSvg } from '@/lib/qr';
import EtiquetaQR, { lineasEtiquetaRollo } from '@/components/EtiquetaQR';
import BotonImprimir from '@/components/BotonImprimir';
import { saldosPorTela } from '@/modules/movimientos-tela/service';

export const metadata = { title: 'QR de los rollos · Nauty Blue' };

/**
 * Etiquetas QR de los rollos del inventario (desde Inventario Telas): una por rollo, con su propio
 * QR (el mismo de la verificación). No salen los rollos agotados.
 */
export default async function QrRollosInventarioPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const { telas } = await searchParams;
  const ids = String(typeof telas === 'string' ? telas : '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  const [todos, saldos] = await Promise.all([rollosRegistrados(ids), saldosPorTela(ids)]);
  const rollos = todos.filter((r) => r.estado !== 'agotado');
  const etiquetas = await Promise.all(
    rollos.map(async (r) => ({
      ...r,
      svg: await (r.rolloId ? qrRolloSvg(r.rolloId) : qrSinOcSvg(r.rolloSinOcId)),
      barras: r.rolloId ? barrasRolloSvg(r.rolloId) : barrasSinOcSvg(r.rolloSinOcId),
    })),
  );

  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>QR de los rollos</h1>
        <Link href="/telas">← Volver al inventario</Link>
      </div>
      <p className="ayuda">
        {etiquetas.length} etiqueta{etiquetas.length === 1 ? '' : 's'}, una por cada rollo en bodega o en corte: cada rollo tiene su
        propio QR.
      </p>
      {etiquetas.length === 0 ? (
        <div className="tarjeta vacio">No hay rollos para etiquetar.</div>
      ) : (
        <>
          <div className="no-imprimir" style={{ marginBottom: '1rem' }}>
            <BotonImprimir />
          </div>
          <div className="hoja-etiquetas">
            {etiquetas.map((r) => (
              <EtiquetaQR
                key={r.id}
                svg={r.svg}
                barras={r.barras}
                codigo={r.codigo}
                tipo={r.referencia}
                color={r.color}
                lineas={lineasEtiquetaRollo(r, saldos[r.telaId]?.ubicaciones?.[0])}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
