import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { formatoFechaHora } from '@/lib/formato';
import { diaDe, enHoras, ESTADOS_CONFECCION, porPrenda, resumenConfeccion, TEJIDOS, TEXTO_DESCANSOS, textoMinutos, textoPorPrenda } from '@/lib/confeccion';
import { listarCategorias, listarProcesos, obtenerConfeccion, tejidoSugerido } from '@/modules/confeccion/service';
import EscogerCategoria from './EscogerCategoria';
import Sesiones from './Sesiones';
import CerrarConfeccion from './CerrarConfeccion';
import { idValido } from '@/lib/numeros';

export const metadata = { title: 'Confección de una referencia · Nauty Blue' };

/** Una referencia en Confección: sus datos, las sesiones de trabajo y el total de minutos. */
export default async function ReferenciaConfeccionPage({ params }) {
  const sesion = await requerirRol('ADMIN', 'CONFECCION');
  const id = idValido((await params).id);
  if (!id) notFound();
  const o = await obtenerConfeccion(id);
  if (!o) notFound();
  const c = o.confeccion;
  const abierta = c?.estado === 'EN_PROCESO';
  const [categorias, procesos, sugerido] = await Promise.all([
    !c || abierta ? listarCategorias({ soloActivas: true }) : [],
    abierta ? listarProcesos({ soloActivos: true }) : [],
    c ? '' : tejidoSugerido(id),
  ]);
  const ahora = Date.now();
  const r = resumenConfeccion(c?.sesiones, ahora);
  const opciones = categorias.map(({ id: cid, tejido, nombre }) => ({ id: cid, tejido, nombre }));

  return (
    <>
      <div className="encabezado">
        <h1>OP {o.op} · Ref. {o.referencia} <span className={`etiqueta estado-ot ${o.estado === 'TERMINADA' ? 'FINALIZADA' : o.estado === 'EN_PROCESO' ? 'EN_PROCESO' : 'PENDIENTE'}`}>{ESTADOS_CONFECCION[o.estado]}</span></h1>
        <div className="botones-descarga">
          <Link href="/confeccion">← Volver</Link>
          <Link href={`/confeccion/${id}/ficha`} className="boton secundario">Ver ficha de trabajo</Link>
          {c && <Link href={`/confeccion/${id}/reporte`} className="boton">Ver reporte</Link>}
        </div>
      </div>

      <section className="tarjeta conf-datos">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {o.dibujo && <img src={o.dibujo} alt={`Dibujo de la referencia ${o.referencia}`} />}
        <dl>
          <div className="ancho"><dt>Descripción</dt><dd>{o.descripcion || '—'}</dd></div>
          <div className="ancho"><dt>Telas</dt><dd>{o.telas.join(', ') || '—'}</dd></div>
          <div><dt>Prendas cortadas</dt><dd><strong>{o.unidades ?? '—'}</strong></dd></div>
          <div><dt>Por talla</dt><dd>{o.tallas.map((t) => `${t.talla}: ${t.total}`).join(' · ') || '—'}</dd></div>
          {c && <div><dt>Prenda</dt><dd>{TEJIDOS[c.tejido]} · {c.categoria}</dd></div>}
          {c && <div><dt>Inició</dt><dd>{formatoFechaHora(c.iniciadaEn)} · {c.iniciadaPor}</dd></div>}
          {c?.terminadaEn && <div><dt>Terminó</dt><dd>{formatoFechaHora(c.terminadaEn)} · {c.terminadaPor}</dd></div>}
        </dl>
      </section>

      {!c && (
        <section className="tarjeta">
          <h2>Iniciar confección</h2>
          <p className="ayuda">Escoge el tejido y la categoría de la prenda. Después anotas las sesiones de trabajo.</p>
          <EscogerCategoria ordenId={id} categorias={opciones} tejidoInicial={sugerido} />
        </section>
      )}

      {c && (
        <>
          <section className="tarjeta">
            <div className="resumen-trabajo">
              <div><span>Tiempo total</span><strong>{textoMinutos(r.minutos)}</strong>{enHoras(r.minutos) && <span className="nota">{enHoras(r.minutos)}</span>}</div>
              <div><span>Entre todas las personas</span><strong>{textoMinutos(r.persona)}</strong>{enHoras(r.persona) && <span className="nota">{enHoras(r.persona)}</span>}</div>
              <div><span>Por prenda</span><strong>{textoPorPrenda(porPrenda(r.persona, o.unidades))}</strong></div>
            </div>
            <p className="nota" style={{ marginBottom: 0 }}>
              Se descuentan solos {TEXTO_DESCANSOS}. “Entre todas las personas” multiplica cada sesión por su número de personas: 3 personas durante 10 minutos son 30 minutos.
            </p>
          </section>

          <Sesiones ordenId={id} abierta={abierta} sesiones={c.sesiones} procesos={procesos.map(({ id: pid, nombre }) => ({ id: pid, nombre }))} hoy={diaDe(ahora)} ahora={ahora} />

          {abierta && (
            <details className="tarjeta">
              <summary>Corregir el tejido o la categoría</summary>
              <div style={{ marginTop: '.9rem' }}>
                <EscogerCategoria ordenId={id} categorias={opciones} tejidoInicial={c.tejido} categoriaInicial={c.categoriaId} corregir />
              </div>
            </details>
          )}
          <CerrarConfeccion ordenId={id} abierta={abierta} puedeCerrar={c.sesiones.length > 0 && r.abiertas === 0} puedeReabrir={sesion.rol === 'ADMIN'} />
        </>
      )}
    </>
  );
}
