import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { formatoFechaHora } from '@/lib/formato';
import { formatoDuracion } from '@/lib/corte';
import { textoSalida } from '@/lib/jornada';
import { SUBPROCESOS, NOMBRE_SUBPROCESO, ESTADOS_TRABAJO, resumenTiempos, trazoTerminado, personasDe, estadoSubproceso, sinPrecios } from '@/lib/trabajo';
import { fichaParaImprimir } from '@/lib/ficha';
import { obtenerOrdenTrabajo, ocupacionPersonal, tiemposDeOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { obtenerOrdenCorte, entradasDeHoja } from '@/modules/ordenes-corte/service';
import { listarCortadores } from '@/modules/cortadores/service';
import { iniciarOrdenTrabajoAction, anularOrdenTrabajoAction, mandarAPendientesAction, quitarAvisoDisenoAction } from '@/modules/ordenes-trabajo/actions';
import { ResumenVivo } from '../TiempoVivo';
import Subproceso from './Subproceso';
import RollosExtendido from './RollosExtendido';
import { BotonFinalizar, BotonAnular } from './Cierre';
import FichaImpresa from './ficha/FichaImpresa';
import { marcarFichasVistas } from '@/modules/fichas-nuevas/service';
import { existenciasTelas } from '@/modules/inventario/service';
import { telaParaOrden } from '@/lib/stock-tela';
import TelaEnBodega from './TelaEnBodega';

export const metadata = { title: 'Orden de trabajo · Nauty Blue' };

const AVISOS = {
  'ya-iniciada': 'Esta orden ya la había iniciado alguien más.',
  'no-anular': 'Solo se puede anular una orden pendiente (que nadie haya iniciado).',
};

export default async function OrdenTrabajoPage({ params, searchParams }) {
  const sesion = await requerirRol('ADMIN', 'CORTE');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [o, cortadores, ocupacion] = await Promise.all([obtenerOrdenTrabajo(id), listarCortadores({ soloActivos: true }), ocupacionPersonal()]);
  if (!o) notFound();
  // Al abrir la ficha se quita del aviso de fichas nuevas de esta persona.
  await marcarFichasVistas(sesion.id, [id]).catch(() => {});
  const aviso = AVISOS[(await searchParams)?.aviso];
  const ahora = Date.now();
  const enProceso = o.estado === 'EN_PROCESO';
  const cerrada = o.estado === 'FINALIZADA' || o.estado === 'ANULADA' || o.estado === 'HISTORICA';
  // Pendientes, anuladas e históricas no tienen tiempos.
  const conTiempos = !['PENDIENTE', 'ANULADA', 'HISTORICA'].includes(o.estado);
  const r = resumenTiempos(o.subprocesos, ahora);
  const terminados = o.subprocesos.filter((s) => s.terminadoEn).length;
  const hoja = o.ordenCorte;
  // La ficha técnica de abajo se llena sola con lo que Corte anotó en la hoja de corte.
  const esAdmin = sesion.rol === 'ADMIN';
  const [hojaCompleta, tiempos, entradas] = await Promise.all([
    hoja ? obtenerOrdenCorte(hoja.id) : null,
    tiemposDeOrdenTrabajo(o.id),
    // Precio y fecha de entrada de las telas sacados de sus rollos (solo los ve el administrador).
    esAdmin && hoja ? entradasDeHoja(hoja.id) : null,
  ]);
  const ficha = fichaParaImprimir(esAdmin ? o : sinPrecios(o), hojaCompleta, tiempos, entradas);
  // Rollos escaneados en Extendido que todavía no están en la hoja de corte (hay que pasarlos a la hoja).
  const sinHoja = o.rollos.filter((x) => !x.enHoja).length;
  const listoParaFinalizar = terminados === 4 && hoja && hoja.porAnotar === 0 && sinHoja === 0;
  const extendido = o.subprocesos.find((s) => s.tipo === 'EXTENDIDO');
  const extendidoAbierto = !['SIN_INICIAR', 'BLOQUEADO'].includes(estadoSubproceso(extendido, o.subprocesos));
  const lista = cortadores.map((c) => ({ id: c.id, nombre: c.nombre, cargo: c.cargo }));
  // ¿Hay tela? Antes de iniciar y hasta que empiece el Extendido (después los rollos ya salieron de bodega).
  const verStock = o.estado === 'PENDIENTE' || (enProceso && !extendido?.iniciadoEn);
  const stock = verStock ? telaParaOrden(o, await existenciasTelas()) : [];

  return (
    <>
      <div className="encabezado">
        <h1>
          OP {o.op} · Ref. {o.referencia} <span className={`etiqueta estado-ot ${o.estado}`}>{ESTADOS_TRABAJO[o.estado]}</span>
        </h1>
        <div className="acciones-fila">
          <Link href="/corte/trabajo">← Volver</Link>
          <Link href={`/corte/trabajo/${o.id}/ficha`} className="boton secundario">🖨 Ficha técnica</Link>
          {!cerrada && <Link href={`/corte/trabajo/${o.id}/editar`} className="boton secundario">Editar ficha</Link>}
          {o.estado === 'PENDIENTE' && <BotonAnular ordenId={o.id} anular={anularOrdenTrabajoAction} />}
        </div>
      </div>

      {aviso && <div className="alerta aviso" role="status">{aviso}</div>}

      {o.cambioDisenoEn && (
        <div className="alerta aviso" role="status">
          <strong>Diseño cambió esta ficha</strong> el {formatoFechaHora(o.cambioDisenoEn)}, cuando la orden ya estaba{' '}
          {o.estado === 'FINALIZADA' ? 'finalizada' : 'en proceso'}. Aquí no se cambió nada: revisen el Excel{o.archivo ? ` “${o.archivo}”` : ''} y,
          si hace falta, corrijan la ficha a mano.
          <form action={quitarAvisoDisenoAction} style={{ marginTop: '.5rem' }}>
            <input type="hidden" name="id" value={o.id} />
            <button type="submit" className="secundario pequeno">Ya lo revisé</button>
          </form>
        </div>
      )}

      {o.advertencias.length > 0 && (
        <div className="alerta aviso" role="note">
          <strong>Al leer el Excel de Diseño:</strong>
          <ul style={{ margin: '.25rem 0 0' }}>
            {o.advertencias.map((a) => <li key={a}>{a}</li>)}
          </ul>
        </div>
      )}

      {o.estado === 'HISTORICA' && (
        <div className="tarjeta tarjeta-cronometro sin-iniciar">
          <h2 style={{ marginTop: 0 }}>OP histórica de Diseño</h2>
          <p>
            Se cargó de la carpeta de Diseño{o.archivo ? ` (${o.archivo})` : ''}. Se puede ver e imprimir, pero no está en pendientes. Si hay
            que volver a cortarla, mándala a pendientes.
          </p>
          <form action={mandarAPendientesAction}>
            <input type="hidden" name="id" value={o.id} />
            <button type="submit">Mandar a pendientes</button>
          </form>
        </div>
      )}

      {o.estado === 'PENDIENTE' && (
        <div className="tarjeta tarjeta-cronometro sin-iniciar">
          <h2 style={{ marginTop: 0 }}>Orden pendiente</h2>
          <p>
            {o.origen === 'EXCEL'
              ? `Llegó del Excel de Diseño${o.archivo ? ` (${o.archivo})` : ''}${o.archivoModificado ? `, guardado el ${formatoFechaHora(o.archivoModificado)}` : ''}.`
              : `Montada el ${formatoFechaHora(o.creadoEn)}${o.creadoPor ? ` por ${o.creadoPor}` : ''}.`}{' '}
            Al iniciarla sale de pendientes y se abre el
            Trazo. Después del Trazo se abren Extendido, Corte y Tiqueteo.
          </p>
          <form action={iniciarOrdenTrabajoAction}>
            <input type="hidden" name="id" value={o.id} />
            <button type="submit" className="grande">▶ Iniciar orden de trabajo</button>
          </form>
        </div>
      )}

      {stock.length > 0 && <TelaEnBodega filas={stock} />}

      {conTiempos && (
        <div className="tarjeta">
          <h2 style={{ marginTop: 0 }}>Tiempos</h2>
          <ResumenVivo subprocesos={o.subprocesos} ahoraServidor={ahora} />
          <div className="tiempos-subprocesos">
            {SUBPROCESOS.map((tipo) => (
              <div key={tipo}>
                <span>{NOMBRE_SUBPROCESO[tipo]}</span>
                <strong>{formatoDuracion(r.porSubproceso[tipo])}</strong>
              </div>
            ))}
          </div>
          <p className="nota" style={{ marginBottom: 0 }}>
            Iniciada el {o.iniciadaEn ? formatoFechaHora(o.iniciadaEn) : '—'}{o.iniciadaPor ? ` por ${o.iniciadaPor}` : ''}
            {o.finalizadaEn && ` · Finalizada el ${formatoFechaHora(o.finalizadaEn)}${o.finalizadaPor ? ` por ${o.finalizadaPor}` : ''}`}.
            {enProceso && ` A las ${textoSalida()} los tiempos que sigan corriendo se pausan solos.`}
          </p>
        </div>
      )}

      {conTiempos && (
        <div className="subprocesos">
          {SUBPROCESOS.map((tipo) => (
            <Subproceso
              key={tipo}
              ordenId={o.id}
              estadoOrden={o.estado}
              sub={o.subprocesos.find((s) => s.tipo === tipo)}
              subprocesos={o.subprocesos}
              cortadores={lista}
              ocupacion={ocupacion}
              ahoraServidor={ahora}
              puedeCorregir={sesion.rol === 'ADMIN'}
            >
              {tipo === 'EXTENDIDO' && ((enProceso && extendidoAbierto) || o.rollos.length > 0) && (
                <RollosExtendido ordenId={o.id} rollos={o.rollos} puedeEscanear={enProceso && extendidoAbierto} />
              )}
            </Subproceso>
          ))}
        </div>
      )}

      {conTiempos && (
        <div className="tarjeta" id="cierre">
          <h2 style={{ marginTop: 0 }}>Cierre en Tiqueteo</h2>
          <p className="nota" style={{ marginTop: 0 }}>
            Al final del Tiqueteo se llena la hoja de corte. Llega con lo que ya trae la orden (OP, telas, descripción, los rollos
            escaneados en Extendido, el personal y los tiempos): solo se completa lo que falta y cuántos metros se usaron de cada rollo
            (eso actualiza el inventario).
          </p>
          <ul className="lista-cierre">
            <li className={terminados === 4 ? 'hecho' : ''}>
              Subprocesos terminados: {terminados} de 4
              {terminados < 4 && ` (falta ${SUBPROCESOS.filter((t) => !o.subprocesos.find((s) => s.tipo === t).terminadoEn).map((t) => NOMBRE_SUBPROCESO[t]).join(', ')})`}
            </li>
            <li className={hoja ? 'hecho' : ''}>
              Hoja de corte: {hoja ? <Link href={`/corte/ordenes/${hoja.id}`}>{hoja.codigo}</Link> : 'sin llenar'}
            </li>
            <li className={o.rollos.length && sinHoja === 0 && (!hoja || hoja.porAnotar === 0) && hoja ? 'hecho' : ''}>
              Rollos: {o.rollos.length} escaneado(s) en Extendido
              {sinHoja > 0 && hoja && ` · ${sinHoja} todavía no está(n) en la hoja`}
              {hoja && hoja.porAnotar > 0 && ` · ${hoja.porAnotar} sin anotar cuánto se usó`}
              {hoja && sinHoja === 0 && hoja.porAnotar === 0 && ' · todos con lo usado anotado'}
            </li>
          </ul>
          {enProceso && (
            <div className="acciones-fila" style={{ marginBottom: '.8rem' }}>
              {!hoja &&
                (trazoTerminado(o.subprocesos) ? (
                  <Link href={`/corte/ordenes/nueva?ot=${o.id}`} className="boton">Llenar hoja de corte</Link>
                ) : (
                  <span className="nota">La hoja de corte se puede llenar cuando termine el Trazo.</span>
                ))}
              {hoja && (
                <Link href={`/corte/ordenes/${hoja.id}/editar${hoja.porAnotar || sinHoja ? '#uso-rollos' : ''}`} className="boton secundario">
                  {hoja.porAnotar || sinHoja ? 'Anotar lo usado de los rollos' : 'Editar hoja de corte'}
                </Link>
              )}
            </div>
          )}
          {enProceso && <BotonFinalizar ordenId={o.id} listo={Boolean(listoParaFinalizar)} />}
          {o.estado === 'FINALIZADA' && (
            <p style={{ marginBottom: 0 }}>
              <strong>Orden finalizada.</strong> Personal:{' '}
              {SUBPROCESOS.flatMap((t) => personasDe(o.subprocesos.find((s) => s.tipo === t)))
                .filter((p, i, l) => l.findIndex((x) => x.id === p.id) === i)
                .map((p) => p.nombre)
                .join(', ') || '—'}
              .
            </p>
          )}
        </div>
      )}

      <details className="tarjeta ficha-tecnica" open={o.estado === 'PENDIENTE'}>
        <summary><h2>Ficha técnica</h2></summary>
        {!hojaCompleta && (
          <p className="nota">
            Las unidades cortadas, capas, metros extendidos, retazos, faltante y promedio real se llenan solos cuando Corte guarde la
            hoja de corte.
          </p>
        )}
        <FichaImpresa f={ficha} esAdmin={sesion.rol === 'ADMIN'} />
        <p className="nota">
          {o.origen === 'MANUAL' ? 'Ficha escrita a mano' : `Ficha leída del Excel ${o.archivo ?? ''}`}
          {o.creadoEn && ` · montada el ${formatoFechaHora(o.creadoEn)}`}
          {o.creadoPor && ` por ${o.creadoPor}`}.
        </p>
      </details>
    </>
  );
}
