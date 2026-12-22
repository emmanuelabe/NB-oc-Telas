import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { sinPrecios } from '@/lib/trabajo';
import { fichaParaImprimir, datosEditorTallas } from '@/lib/ficha';
import { obtenerOrdenTrabajo, cambiosDeFicha, tiemposDeOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { obtenerOrdenCorte, entradasDeHoja } from '@/modules/ordenes-corte/service';
import BotonImprimir from '@/components/BotonImprimir';
import FichaImpresa from './FichaImpresa';
import UnaHoja from './UnaHoja';
import EditarTallas from './EditarTallas';
import AlDia from './AlDia';
import { AvisoDiseno, HistorialFicha } from './CambiosFicha';

export const metadata = { title: 'Ficha técnica · Nauty Blue' };

/**
 * Ficha técnica / orden de trabajo para imprimir (carta vertical): igual a la de Diseño y con lo que
 * llenó Corte en la hoja de corte. Los precios de las telas solo los ve el administrador.
 */
export default async function FichaTecnicaPage({ params }) {
  const sesion = await requerirRol('ADMIN', 'CORTE');
  const esAdmin = sesion.rol === 'ADMIN';
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const orden = await obtenerOrdenTrabajo(id);
  if (!orden) notFound();
  const [hoja, tiempos, entradas, cambios] = await Promise.all([
    orden.ordenCorte ? obtenerOrdenCorte(orden.ordenCorte.id) : null,
    tiemposDeOrdenTrabajo(id),
    // Precio y fecha de entrada de las telas sacados de sus rollos (solo los ve el administrador).
    esAdmin && orden.ordenCorte ? entradasDeHoja(orden.ordenCorte.id) : null,
    cambiosDeFicha(id, { conPrecios: esAdmin }),
  ]);
  const f = fichaParaImprimir(esAdmin ? orden : sinPrecios(orden), hoja, tiempos, entradas);

  return (
    <>
      <AlDia ordenId={id} version={orden.version} />
      <div className="encabezado no-imprimir">
        <h1>Ficha técnica · OP {f.op}</h1>
        <div className="botones-descarga">
          <Link href={`/corte/trabajo/${id}`}>← Volver</Link>
          <BotonImprimir texto="Imprimir ficha" simple />
          <a href={`/corte/trabajo/${id}/ficha/descargar?formato=pdf`} className="boton secundario" download>⬇ Descargar PDF</a>
          <a href={`/corte/trabajo/${id}/ficha/descargar?formato=excel`} className="boton secundario" download>⬇ Descargar Excel</a>
        </div>
      </div>
      {!hoja && (
        <div className="alerta aviso no-imprimir" role="status">
          Esta orden todavía no tiene hoja de corte: las unidades cortadas, capas, metros extendidos, retazos y faltantes salen cuando
          Corte la llene al final de Tiqueteo.
        </div>
      )}

      <AvisoDiseno orden={orden} cambios={cambios} />
      {!['FINALIZADA', 'ANULADA', 'HISTORICA'].includes(orden.estado) && <EditarTallas ordenId={id} {...datosEditorTallas(orden)} />}

      <FichaImpresa f={f} esAdmin={esAdmin} />
      <UnaHoja />
      <HistorialFicha cambios={cambios} />
    </>
  );
}
