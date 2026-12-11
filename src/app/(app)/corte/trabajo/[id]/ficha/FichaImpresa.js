import { formatoDuracion } from '@/lib/corte';
import { ESTADOS_TRABAJO } from '@/lib/trabajo';
import { numeroFicha, textoFaltante } from '@/lib/ficha';

const fechaCorta = (texto) => (texto ? texto.split('-').reverse().join('/') : '');

/** Recuadro con título y su valor (como las casillas de la ficha de Diseño). */
function Casilla({ titulo, children, className = '' }) {
  return (
    <div className={`ficha-casilla ${className}`}>
      <span className="ficha-titulo">{titulo}</span>
      <div className="ficha-valor">{children || ' '}</div>
    </div>
  );
}

/**
 * La ficha técnica / orden de trabajo igual a la de Diseño, con lo que llenó Corte en la hoja de corte
 * (unidades cortadas, capas, metros extendidos, retazos, faltante y promedio real). f: fichaParaImprimir.
 * Se usa en la ficha para imprimir y en el detalle de la orden de trabajo. Los precios, solo el administrador.
 */
export default function FichaImpresa({ f, esAdmin }) {
  const muestras = f.imagenes.filter((i) => i.tipo === 'muestra');
  const dibujos = ['frente', 'espalda'].flatMap((tipo) => f.imagenes.filter((i) => i.tipo === tipo));
  const preciosLlenos = esAdmin && f.telas.some((t) => t.precio || t.fechaEntrada || t.factura);
  return (
    <div className="ficha-impresa">
      <div className="ficha-cabeza">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/logo.png" alt="Nauty Blue" className="ficha-logo" />
        <div className="ficha-nombre">FICHA TÉCNICA / ORDEN DE TRABAJO</div>
        <div className="ficha-numero">
          <span>N°</span>
          <strong>{f.op}</strong>
        </div>
      </div>
      <div className="ficha-fila c3">
        <Casilla titulo="Referencia"><strong className="ficha-grande">{f.referencia}</strong></Casilla>
        <Casilla titulo="Fecha">{fechaCorta(f.fecha)}</Casilla>
        <Casilla titulo="PLU">{f.plu}</Casilla>
      </div>
      <div className="ficha-fila c2">
        <Casilla titulo="Molde">{f.molde}</Casilla>
        <Casilla titulo="Estado">{ESTADOS_TRABAJO[f.estado] ?? f.estado}</Casilla>
      </div>
      <Casilla titulo="Descripción de diseño" className="texto-largo">{f.descripcion}</Casilla>
      <Casilla titulo="Instrucción de lavado" className="texto-largo">{f.lavado}</Casilla>
      <Casilla titulo="Hilos" className="texto-largo">{f.hilos}</Casilla>

      <table className="ficha-tabla">
        <thead>
          <tr>
            <th>Insumos</th>
            <th>Medida</th>
            <th>Cant./prenda</th>
            {f.tallas.map((t) => <th key={t}>{t}</th>)}
          </tr>
        </thead>
        <tbody>
          {(f.insumos.length ? f.insumos : [{ insumo: '', medida: '', cantidad: '', porTalla: f.tallas.map(() => ''), notaTallas: '' }]).map((i, k) => (
            <tr key={k}>
              <td>
                {i.insumo || ' '}
                {i.notaTallas && <div className="nota">{i.notaTallas}</div>}
              </td>
              <td>{i.medida}</td>
              <td className="num">{i.cantidad}</td>
              {i.porTalla.map((m, j) => <td key={j} className="num">{m}</td>)}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ficha-fila c2">
        <Casilla titulo="Procesos" className="texto-largo">{f.procesos}</Casilla>
        <Casilla titulo="Marquilla" className="texto-largo">{f.marquilla}</Casilla>
      </div>
      <Casilla titulo="Especificaciones" className="texto-largo">{f.especificaciones}</Casilla>

      <div className="ficha-fila ficha-imagenes">
        <Casilla titulo="Muestras telas">
          {muestras.length ? (
            <div className="ficha-muestras">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {muestras.map((m) => <img key={m.url} src={m.url} alt="Muestra de tela" />)}
            </div>
          ) : (
            <span className="nota">Sin muestras</span>
          )}
        </Casilla>
        <Casilla titulo="Frente / espalda">
          {dibujos.length ? (
            <div className="ficha-dibujos">
              {dibujos.map((d) => (
                <figure key={d.url}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={d.url} alt={d.tipo === 'frente' ? 'Frente' : 'Espalda'} />
                  <figcaption>{d.tipo === 'frente' ? 'Frente' : 'Espalda'}</figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <span className="nota">Sin dibujos</span>
          )}
        </Casilla>
      </div>

      <table className="ficha-tabla ficha-tallas">
        <thead>
          <tr>
            <th>Tallas</th>
            {f.tallas.map((t) => <th key={t}>{t}</th>)}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Proporción</th>
            {f.filaTallas.proporcion.map((v, j) => <td key={j} className="num">{v}</td>)}
            <td></td>
          </tr>
          <tr className="llena-corte">
            <th>Real</th>
            {f.filaTallas.real.map((v, j) => <td key={j} className="num">{v}</td>)}
            <td></td>
          </tr>
          <tr className="llena-corte">
            <th>Unidades cortadas</th>
            {f.filaTallas.unidades.map((v, j) => <td key={j} className="num">{v === null ? '' : v}</td>)}
            <td className="num"><strong>{f.totalUnidades ?? ''}</strong></td>
          </tr>
        </tbody>
      </table>

      <table className="ficha-tabla ficha-telas">
        <thead>
          <tr>
            <th>Tela</th>
            <th>Ancho tela</th>
            <th>Largo trazo</th>
            <th>Promedio teórico</th>
            <th>Promedio real</th>
            <th>Capas</th>
            <th>Mts extendidos</th>
            <th>Sesgos</th>
            <th>Retazos</th>
            <th>Faltante</th>
          </tr>
        </thead>
        <tbody>
          {(f.telas.length ? f.telas : [{}]).map((t, k) => (
            <tr key={k}>
              <td>
                {t.tela || ' '}
                {t.color && <div className="nota">{t.color}</div>}
              </td>
              <td className="num">{t.ancho}</td>
              <td className="num">{t.largoTrazo}</td>
              <td className="num">{t.promedioTeorico}</td>
              <td className="num llena-corte">{t.promedioReal}</td>
              <td className="num llena-corte">{numeroFicha(t.capas)}</td>
              <td className="num llena-corte">{numeroFicha(t.extendidos)}</td>
              <td className="num llena-corte">{numeroFicha(t.sesgos)}</td>
              <td className="num llena-corte">{numeroFicha(t.retazos)}</td>
              <td className="num llena-corte">{textoFaltante(t.faltante)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {esAdmin && (
        <table className="ficha-tabla ficha-precios">
          <thead>
            <tr>
              <th>Tela</th>
              <th>Precio ($)</th>
              <th>Fecha entrada</th>
              <th>No. factura</th>
            </tr>
          </thead>
          <tbody>
            {(preciosLlenos ? f.telas : f.telas.length ? f.telas : [{}]).map((t, k) => (
              <tr key={k}>
                <td>{t.tela || ' '}{t.color ? ` · ${t.color}` : ''}</td>
                <td className="num">{t.precio}</td>
                <td>{t.fechaEntrada}</td>
                <td>{t.factura}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {(f.hoja || f.tiempos?.suma > 0) && (
        <p className="ficha-pie">
          {f.hoja && <>Hoja de corte {f.hoja.codigo}. </>}
          {f.tiempos?.suma > 0 && (
            <>
              Tiempo total de la orden: <strong>{formatoDuracion(f.tiempos.suma)}</strong> (
              {f.tiempos.filas.filter((x) => x.segundos > 0).map((x) => `${x.nombre} ${formatoDuracion(x.segundos)}`).join(' · ')}).{' '}
            </>
          )}
          {f.hoja?.personas.length > 0 && <>Personal: {f.hoja.personas.join(', ')}.</>}
        </p>
      )}
    </div>
  );
}
