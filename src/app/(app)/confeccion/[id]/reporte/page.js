import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import BotonImprimir from '@/components/BotonImprimir';
import { obtenerConfeccion } from '@/modules/confeccion/service';
import { reporteConfeccion } from '@/modules/reportes/confeccion';
import { idValido } from '@/lib/numeros';

export const metadata = { title: 'Reporte de confección · Nauty Blue' };

/** Formato del reporte de una referencia: arriba sus datos, abajo cada sesión y al final el total de minutos. */
export default async function ReporteConfeccionPage({ params }) {
  await requerirRol('ADMIN', 'CONFECCION');
  const id = idValido((await params).id);
  const o = id ? await obtenerConfeccion(id) : null;
  if (!o?.confeccion) notFound();
  const d = reporteConfeccion(o);
  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>Reporte de confección</h1>
        <div className="botones-descarga">
          <Link href={`/confeccion/${id}`}>← Volver</Link>
          <BotonImprimir texto="Imprimir" simple />
          <a href={`/confeccion/${id}/reporte/descargar`} className="boton secundario" download>⬇ Descargar PDF</a>
        </div>
      </div>
      <article className="tarjeta formato">
        <header className="formato-cabeza">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/logo.png" alt="Nauty Blue" />
          <h2>REPORTE DE CONFECCIÓN</h2>
          <span className="nota">{d.generado}</span>
        </header>
        <dl className="formato-datos">
          {d.datos.map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}
        </dl>
        <h3>Sesiones de trabajo</h3>
        <div className="tabla-contenedor">
          <table className="formato-tabla">
            <thead>
              <tr><th>Fecha</th><th>Proceso</th><th className="num">Personas</th><th>Empezaron</th><th>Terminaron</th><th className="num">Descanso</th><th className="num">Minutos</th><th className="num">Minutos-persona</th></tr>
            </thead>
            <tbody>
              {d.filas.map((f) => (
                <tr key={f.id}>
                  <td>{f.fecha}</td>
                  <td>{f.proceso}{f.nota && <div className="nota">{f.nota}</div>}</td>
                  <td className="num">{f.personas}</td>
                  <td>{f.inicio}</td>
                  <td>{f.fin}</td>
                  <td className="num">{f.descanso}</td>
                  <td className="num">{f.minutos.toLocaleString('es-CO')}</td>
                  <td className="num">{f.persona.toLocaleString('es-CO')}</td>
                </tr>
              ))}
              {d.filas.length === 0 && <tr><td colSpan={8} className="vacio">Todavía no hay sesiones.</td></tr>}
            </tbody>
            {d.filas.length > 0 && (
              <tfoot><tr><td colSpan={6}>Total</td><td className="num">{d.total.toLocaleString('es-CO')}</td><td className="num">{d.persona.toLocaleString('es-CO')}</td></tr></tfoot>
            )}
          </table>
        </div>
        <div className="formato-total">
          <div><span>Tiempo total de la referencia</span><strong>{d.textoTotal}</strong></div>
          <div><span>Entre todas las personas</span><strong>{d.textoPersona}</strong></div>
          <div><span>Por prenda</span><strong>{d.porPrenda}</strong></div>
        </div>
        <p className="nota">{d.nota}</p>
      </article>
    </>
  );
}
