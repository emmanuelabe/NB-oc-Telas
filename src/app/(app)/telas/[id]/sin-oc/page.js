import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerTela } from '@/modules/telas/service';
import { listarRollosSinOc } from '@/modules/escaneos/service';
import { solicitarRollosSinOcAction, vistaPreviaSinOcAction } from '@/modules/escaneos/actions';
import { qrSinOcSvg, barrasSinOcSvg } from '@/lib/qr';
import { slugTipo } from '@/lib/reglas';
import { formatoNumero, formatoFechaHora } from '@/lib/formato';
import EtiquetaQR from '@/components/EtiquetaQR';
import BotonImprimir from '@/components/BotonImprimir';
import SolicitarSinOcForm from './SolicitarSinOcForm';
import ImprimirAlEntrar from './ImprimirAlEntrar';
import { etiquetaSinOc, ubicacionDeTela } from '@/modules/escaneos/etiquetas-sin-oc';
import { saldosPorTela } from '@/modules/movimientos-tela/service';

export const metadata = { title: 'QR sin OC · Nauty Blue' };

/**
 * QR de rollos sin orden de compra (caso excepcional): se solicitan aquí, cada rollo recibe su
 * ID (SOC-00001) y su QR. Al escanearlo la primera vez queda registrado en los rollos de la tela.
 */
export default async function RollosSinOcPage({ params, searchParams }) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const { id } = await params;
  const sp = await searchParams;
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();
  const tela = await obtenerTela(idNumero);
  if (!tela) notFound();

  const [rollos, saldos] = await Promise.all([listarRollosSinOc(tela.id), saldosPorTela([tela.id])]);
  const ubicacionTela = ubicacionDeTela(saldos, tela.id);
  const nuevos = new Set(
    (typeof sp.nuevos === 'string' ? sp.nuevos : '')
      .split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0),
  );
  // Etiquetas: las recién solicitadas, o si no, las que aún no se han registrado.
  const paraImprimir = nuevos.size ? rollos.filter((r) => nuevos.has(r.id)) : rollos.filter((r) => !r.registradoEn);
  const etiquetas = await Promise.all(paraImprimir.map(async (r) => ({ ...r, svg: await qrSinOcSvg(r.id), barras: barrasSinOcSvg(r.id) })));
  // Al solicitar, los stickers ya se mandaron a la Brother: aquí se ve en qué va esa solicitud.
  const impresion = typeof sp.impresion === 'string' ? sp.impresion : '';
  const solicitudInicial = nuevos.size && impresion === 'error' ? 'error' : nuevos.size && /^\d{1,9}$/.test(impresion) ? Number(impresion) : null;
  const titulo = `${tela.referencia}${tela.color ? ` · ${tela.color}` : ''}`;

  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>QR sin OC · {titulo}</h1>
        <Link href={`/telas?tipo=${slugTipo(tela.nombre)}`}>← Volver a la tela</Link>
      </div>
      <p className="ayuda no-imprimir">
        Para rollos que no llegaron con una orden de compra. Cada rollo recibe su propio ID y su QR, marcado como{' '}
        <strong>QR solicitado sin OC</strong>. Al escanearlo la primera vez queda registrado en los rollos de esta tela.
      </p>

      <div className="no-imprimir">
        <SolicitarSinOcForm
          accion={solicitarRollosSinOcAction.bind(null, tela.id)}
          vistaPrevia={vistaPreviaSinOcAction.bind(null, tela.id)}
          tela={titulo}
          saldoSinQr={saldos[tela.id]?.metros ?? 0}
        />
      </div>

      {etiquetas.length > 0 && (
        <>
          <div className="encabezado no-imprimir" style={{ marginTop: '1rem' }}>
            <h2 style={{ margin: 0 }}>
              {nuevos.size ? 'QR recién solicitados' : 'QR sin registrar'} ({etiquetas.length})
            </h2>
            <BotonImprimir solicitudInicial={solicitudInicial} sinBotonBrother />
          </div>
          {nuevos.size > 0 && sp.hoja === '1' && <ImprimirAlEntrar />}
          <div className="hoja-etiquetas">
            {etiquetas.map((r) => {
              const e = etiquetaSinOc(tela, r, ubicacionTela);
              return <EtiquetaQR key={r.id} svg={r.svg} barras={r.barras} codigo={e.codigo} tipo={e.tipo} color={tela.color} lineas={e.lineas} />;
            })}
          </div>
        </>
      )}

      {rollos.length > 0 && (
        <div className="no-imprimir">
          <h2>QR solicitados de esta tela</h2>
          <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th>ID</th>
                  <th className="num">Metraje</th>
                  <th>Solicitado</th>
                  <th>Motivo</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {rollos.map((r) => (
                  <tr key={r.id}>
                    <td data-label="ID" className="celda-titulo">{r.codigo}</td>
                    <td data-label="Metraje" className="num">{r.metraje !== null ? `${formatoNumero(r.metraje)} m` : '—'}</td>
                    <td data-label="Solicitado">
                      {formatoFechaHora(r.solicitadoEn)}
                      <span className="nota"> · {r.solicitadoPor}</span>
                    </td>
                    <td data-label="Motivo">{r.observacion ?? '—'}</td>
                    <td data-label="Estado">
                      {r.registradoEn ? (
                        <span className="etiqueta ACEPTADA">Registrado</span>
                      ) : (
                        <span className="etiqueta PENDIENTE">Sin registrar</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
