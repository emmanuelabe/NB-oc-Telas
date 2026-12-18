import { numeroFicha, textoFaltante } from '@/lib/ficha';

// Filas que siempre tiene la tabla de telas (y la de precios), para escribir a mano si hace falta.
const MIN_TELAS = 3;
const conFilas = (lista, n = MIN_TELAS) => [...lista, ...Array.from({ length: Math.max(0, n - lista.length) }, () => ({}))];

const fechaCorta = (texto) => (texto ? texto.split('-').reverse().join('/') : '');

/** Fila de la parte de arriba: título a la izquierda y su casilla a la derecha (como en el Excel de Diseño). */
function Fila({ titulo, children, className = '' }) {
  return (
    <div className={`ft-fila ${className}`}>
      <span className="ft-rotulo">{titulo}</span>
      <div className="ft-caja">{children || ' '}</div>
    </div>
  );
}

/** Casilla con su título adentro, arriba (Procesos, Marquilla, Especificaciones). */
function Recuadro({ titulo, children, className = '' }) {
  return (
    <div className={`ft-recuadro ${className}`}>
      <span className="ft-rotulo">{titulo}</span>
      <div className="ft-texto">{children || ' '}</div>
    </div>
  );
}

/**
 * La ficha técnica / orden de trabajo con el mismo formato del Excel de Diseño ("FICHA TECNICA /
 * ORDEN DE TRABAJO"), con lo que llenó Corte en la hoja de corte (unidades cortadas, capas, metros
 * extendidos, retazos, faltante y promedio real). f: fichaParaImprimir. Se usa en la ficha para
 * imprimir y en el detalle de la orden de trabajo. Los precios, solo el administrador.
 */
export default function FichaImpresa({ f, esAdmin }) {
  const muestras = f.imagenes.filter((i) => i.tipo === 'muestra');
  const frente = f.imagenes.filter((i) => i.tipo === 'frente');
  const espalda = f.imagenes.filter((i) => i.tipo === 'espalda');
  const precios = esAdmin ? ((f.precios ?? []).length ? f.precios : f.telas) : [];
  const insumos = f.insumos.length ? f.insumos : [{ insumo: '', medida: '', cantidad: '', porTalla: f.tallas.map(() => ''), notaTallas: '' }];
  const telas = conFilas(f.telas);
  return (
    <div className="ficha-impresa">
      <div className="ft-cabeza">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/logo.png" alt="Nauty Blue" className="ft-logo" />
        <div className="ft-titulo">FICHA TECNICA / ORDEN DE TRABAJO</div>
        <dl className="ft-numero">
          <dt>N</dt>
          <dd><strong>{f.op}</strong></dd>
          <dt>FECHA</dt>
          <dd>{fechaCorta(f.fecha)}</dd>
          <dt>PLU</dt>
          <dd className="ft-caja">{f.plu || ' '}</dd>
        </dl>
      </div>

      <div className="ft-fila ft-referencia">
        <span className="ft-rotulo">REFERENCIA</span>
        <div className="ft-caja ft-centro"><strong>{f.referencia}</strong></div>
        <span className="ft-rotulo ft-molde">MOLDE</span>
        <div className="ft-caja ft-centro">{f.molde || ' '}</div>
      </div>
      <Fila titulo="DESCRIPCIÓN DE DISEÑO">{f.descripcion}</Fila>
      <Fila titulo="INSTRUCCIÓN DE LAVADO">{f.lavado}</Fila>
      <Fila titulo="HILOS">{f.hilos}</Fila>

      <table className="ft-tabla ft-insumos">
        <thead>
          <tr>
            <th>INSUMOS</th>
            <th>MEDIDA</th>
            <th>CANT. / PRENDA</th>
            {f.tallas.map((t) => <th key={t}>{t}</th>)}
          </tr>
        </thead>
        <tbody>
          {insumos.map((i, k) => (
            <tr key={k}>
              <td className="ft-centro">
                {i.insumo || ' '}
                {i.notaTallas && <div className="ft-nota">{i.notaTallas}</div>}
              </td>
              <td>{i.medida}</td>
              <td>{i.cantidad}</td>
              {i.porTalla.map((m, j) => <td key={j}>{m}</td>)}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ft-dos">
        <Recuadro titulo="PROCESOS">{f.procesos}</Recuadro>
        <Recuadro titulo="MARQUILLA">{f.marquilla}</Recuadro>
      </div>
      <Recuadro titulo="ESPECIFICACIONES" className="ft-especificaciones">{f.especificaciones}</Recuadro>

      <div className="ft-muestras">
        <span className="ft-rotulo">MUESTRAS<br />TELAS</span>
        <div className="ft-muestras-fotos">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {muestras.map((m, k) => <img key={`${m.url}-${k}`} src={m.url} alt="Muestra de tela" />)}
        </div>
      </div>

      <div className="ft-dibujos">
        <div>
          <span className="ft-rotulo">FRENTE</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {frente.map((d, k) => <img key={`${d.url}-${k}`} src={d.url} alt="Frente" />)}
        </div>
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {espalda.map((d, k) => <img key={`${d.url}-${k}`} src={d.url} alt="Espalda" />)}
        </div>
      </div>

      <table className="ft-tabla ft-tallas">
        <thead>
          <tr>
            <th className="ft-izq">TALLAS</th>
            {f.tallas.map((t) => <th key={t}>{t}</th>)}
            <th>TOTAL</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th className="ft-izq">PROPORCION</th>
            {f.filaTallas.proporcion.map((v, j) => <td key={j}>{v}</td>)}
            <td></td>
          </tr>
          <tr>
            <th className="ft-izq">REAL</th>
            {f.filaTallas.real.map((v, j) => <td key={j}>{v}</td>)}
            <td></td>
          </tr>
          <tr>
            <th className="ft-izq">UNIDADES CORTADAS</th>
            {f.filaTallas.unidades.map((v, j) => <td key={j}>{v === null ? '' : v}</td>)}
            <td><strong>{f.totalUnidades ?? ''}</strong></td>
          </tr>
        </tbody>
      </table>

      <table className="ft-tabla ft-telas">
        <thead>
          <tr>
            <th rowSpan={2}>TELA</th>
            <th rowSpan={2}>ANCHO<br />TELA</th>
            <th rowSpan={2}>LARGO<br />TRAZO</th>
            <th colSpan={2}>PROMEDIOS</th>
            <th rowSpan={2}>CAPAS</th>
            <th rowSpan={2}>MTS<br />EXTENDIDOS</th>
            <th rowSpan={2}>SESGOS</th>
            <th rowSpan={2}>RETAZOS</th>
            <th rowSpan={2}>FALTANTE</th>
          </tr>
          <tr>
            <th>TEORICO</th>
            <th>REAL</th>
          </tr>
        </thead>
        <tbody>
          {telas.map((t, k) => (
            <tr key={k}>
              <th className="ft-izq">
                {t.tela || ' '}
                {t.color && <div className="ft-nota">{t.color}</div>}
              </th>
              <td>{t.ancho}</td>
              <td>{t.largoTrazo}</td>
              <td>{t.promedioTeorico}</td>
              <td>{t.promedioReal}</td>
              <td>{numeroFicha(t.capas)}</td>
              <td>{numeroFicha(t.extendidos)}</td>
              <td>{numeroFicha(t.sesgos)}</td>
              <td>{numeroFicha(t.retazos)}</td>
              <td>{textoFaltante(t.faltante)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {esAdmin && (
        <table className="ft-tabla ft-precios">
          <thead>
            <tr>
              <th className="ft-izq">TELA</th>
              <th>PRECIO ($)</th>
              <th>FECHA ENTRADA</th>
              <th>No. FACTURA</th>
            </tr>
          </thead>
          <tbody>
            {conFilas(precios).map((t, k) => (
              <tr key={k}>
                <th className="ft-izq">{t.tela || ' '}{t.color ? ` · ${t.color}` : ''}</th>
                <td>{t.precio}</td>
                <td>{t.fechaEntrada}</td>
                <td>{t.factura}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
