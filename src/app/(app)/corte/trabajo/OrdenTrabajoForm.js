'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

// Columnas de las tablas de la ficha técnica (como en la hoja de Diseño).
const INSUMO = { insumo: '', medida: '', cantidad: '', medidas: {} };
// "real" no se escribe aquí (sale de la hoja de corte), pero se conserva al guardar la ficha.
const TALLA = { talla: '', proporcion: '', real: '' };
const TELA = { tela: '', color: '', ancho: '', largoTrazo: '', promedioTeorico: '', precio: '', fechaEntrada: '', factura: '' };
const TALLAS_FICHA = ['MINI', 'XXS', 'XS', 'S', 'M', 'L'];
const NOMBRE_IMAGEN = { frente: 'Dibujo de frente', espalda: 'Dibujo de espalda', muestra: 'Muestra de tela' };

const filas = (lista, vacia, minimo) => {
  const l = (lista ?? []).map((f) => ({ ...vacia, ...f }));
  while (l.length < minimo) l.push({ ...vacia, ...(vacia.medidas ? { medidas: {} } : {}) });
  return l;
};

function estadoInicial(inicial) {
  return {
    op: inicial?.op ?? '',
    referencia: inicial?.referencia ?? '',
    fecha: inicial?.fecha ?? '',
    molde: inicial?.molde ?? '',
    plu: inicial?.plu ?? '',
    descripcion: inicial?.descripcion ?? '',
    lavado: inicial?.lavado ?? '',
    hilos: inicial?.hilos ?? '',
    procesos: inicial?.procesos ?? '',
    marquilla: inicial?.marquilla ?? '',
    especificaciones: inicial?.especificaciones ?? '',
    insumos: filas(inicial?.insumos, INSUMO, 3),
    // Una orden nueva trae las tallas de siempre para llenar su proporción.
    tallas: inicial ? filas(inicial.tallas, TALLA, 1) : TALLAS_FICHA.map((talla) => ({ ...TALLA, talla })),
    telas: filas(inicial?.telas, TELA, 2),
    imagenes: inicial?.imagenes ?? [],
  };
}

/**
 * Tabla editable de la ficha (insumos, tallas o telas). Cada columna lee y escribe su campo, o usa
 * leer/poner (las medidas de cada talla de un insumo).
 */
function TablaFicha({ titulo, columnas, lista, vacia, onCambio, maximo, ayuda }) {
  const valor = (f, c) => (c.leer ? c.leer(f) : f[c.campo]) ?? '';
  const cambiarCelda = (i, c, v) => onCambio(lista.map((f, j) => (j === i ? (c.poner ? c.poner(f, v) : { ...f, [c.campo]: v }) : f)));
  const nueva = () => ({ ...vacia, ...(vacia.medidas ? { medidas: {} } : {}) });
  return (
    <div className="tabla-ficha">
      <h3>{titulo}</h3>
      {ayuda && <p className="nota" style={{ marginTop: 0 }}>{ayuda}</p>}
      <div className="tabla-hoja">
        <table>
          <thead>
            <tr>
              {columnas.map((c) => <th key={c.campo}>{c.titulo}</th>)}
              <th aria-label="Quitar"></th>
            </tr>
          </thead>
          <tbody>
            {lista.map((f, i) => (
              <tr key={i}>
                {columnas.map((c) => (
                  <td key={c.campo}>
                    <input
                      className={`celda${c.corta ? ' corta' : ''}`}
                      aria-label={`${c.titulo} ${i + 1}`}
                      value={valor(f, c)}
                      maxLength={c.max ?? 80}
                      placeholder={c.ejemplo}
                      onChange={(e) => cambiarCelda(i, c, e.target.value)}
                    />
                  </td>
                ))}
                <td>
                  <button type="button" className="quitar-trazo" aria-label={`Quitar fila ${i + 1}`}
                    onClick={() => onCambio(lista.length > 1 ? lista.filter((_, j) => j !== i) : [nueva()])}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lista.length < maximo && (
        <button type="button" className="secundario pequeno" onClick={() => onCambio([...lista, nueva()])}>+ Agregar fila</button>
      )}
    </div>
  );
}

/** Para escoger una imagen nueva (frente, espalda o muestras): muestra cuántas se escogieron. */
function ElegirImagen({ tipo, multiple = false, entrada, actuales }) {
  const [escogidas, setEscogidas] = useState(0);
  return (
    <div className="campo">
      <label htmlFor={`img-${tipo}`}>{multiple ? 'Muestras de tela' : NOMBRE_IMAGEN[tipo]}</label>
      <input
        ref={entrada}
        id={`img-${tipo}`}
        type="file"
        accept="image/jpeg,image/png"
        multiple={multiple}
        onChange={(e) => setEscogidas(e.target.files?.length ?? 0)}
      />
      <span className="nota">
        {escogidas
          ? `${escogidas} foto(s) nueva(s)${!multiple && actuales ? ': reemplaza la que hay' : ''}`
          : multiple
            ? 'Puedes escoger varias (JPG o PNG, hasta 5 MB cada una)'
            : 'JPG o PNG, hasta 5 MB'}
      </span>
    </div>
  );
}

/**
 * Formulario de la orden de trabajo: los datos de la ficha técnica que manda Diseño.
 * verPrecios: solo el administrador ve y escribe el precio, la fecha de entrada y la factura de las telas.
 */
export default function OrdenTrabajoForm({ inicial = null, guardar, textoBoton = 'Guardar orden de trabajo', verPrecios = false }) {
  const router = useRouter();
  const [enviando, iniciar] = useTransition();
  const [errores, setErrores] = useState([]);
  const [d, setD] = useState(() => estadoInicial(inicial));
  const entradaFrente = useRef(null);
  const entradaEspalda = useRef(null);
  const entradaMuestra = useRef(null);
  const cambiar = (campo, valor) => setD((x) => ({ ...x, [campo]: valor }));
  const campo = (id, etiqueta, props = {}) => (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <input id={id} value={d[id]} onChange={(e) => cambiar(id, e.target.value)} {...props} />
    </div>
  );
  const texto = (id, etiqueta, props = {}) => (
    <div className="campo" style={{ gridColumn: 'span 2' }}>
      <label htmlFor={id}>{etiqueta}</label>
      <textarea id={id} rows={2} value={d[id]} onChange={(e) => cambiar(id, e.target.value)} {...props} />
    </div>
  );

  // Las columnas de talla de los insumos son las tallas de la ficha (o las de siempre).
  const tallasFicha = [...new Set(d.tallas.map((t) => t.talla.trim().toUpperCase()).filter(Boolean))];
  const columnasTalla = (tallasFicha.length ? tallasFicha : TALLAS_FICHA).map((t) => ({
    campo: `talla-${t}`,
    titulo: t,
    max: 30,
    corta: true,
    leer: (f) => f.medidas?.[t],
    poner: (f, v) => ({ ...f, medidas: { ...(f.medidas ?? {}), [t]: v } }),
  }));

  function enviar(e) {
    e.preventDefault();
    setErrores([]);
    const formData = new FormData();
    formData.append('datos', JSON.stringify(d));
    if (inicial?.huella) formData.append('huella', inicial.huella);
    const frente = entradaFrente.current?.files?.[0];
    const espalda = entradaEspalda.current?.files?.[0];
    if (frente) formData.append('img-frente', frente);
    if (espalda) formData.append('img-espalda', espalda);
    for (const archivo of entradaMuestra.current?.files ?? []) formData.append('img-muestra', archivo);
    iniciar(async () => {
      const r = await guardar(formData);
      if (r?.ok) router.push(`/corte/trabajo/${r.id}`);
      else {
        setErrores(r?.errores ?? ['Ocurrió un error inesperado']);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  return (
    <form onSubmit={enviar}>
      {errores.length > 0 && (
        <div className="alerta error">
          <strong>Revisa lo siguiente:</strong>
          <ul>{errores.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </div>
      )}

      <div className="tarjeta">
        <h2 className="paso"><span>1</span> Datos de la ficha técnica</h2>
        <div className="rejilla">
          {campo('op', 'OP (N° de la ficha) *', { required: true, maxLength: 40, placeholder: 'Ej.: 11902', autoFocus: !inicial })}
          {campo('referencia', 'Referencia de la prenda *', { required: true, maxLength: 60, placeholder: 'Ej.: 40348' })}
          {campo('fecha', 'Fecha', { type: 'date' })}
          {campo('molde', 'Molde', { maxLength: 60 })}
          {campo('plu', 'PLU', { maxLength: 60 })}
          {texto('descripcion', 'Descripción de diseño', { maxLength: 1000, placeholder: 'Ej.: Vestido manga sisa con boleros en falda…' })}
          {texto('lavado', 'Instrucción de lavado', { maxLength: 500 })}
          {texto('hilos', 'Hilos', { maxLength: 500 })}
          {texto('procesos', 'Procesos', { maxLength: 500, placeholder: 'Ej.: Lleva proceso de lavado en la empresa con secadora' })}
          {texto('marquilla', 'Marquilla', { maxLength: 300 })}
          {texto('especificaciones', 'Especificaciones', { maxLength: 5000, rows: 4 })}
        </div>
      </div>

      <div className="tarjeta">
        <h2 className="paso"><span>2</span> Tablas de la ficha</h2>
        <TablaFicha
          titulo="Tallas y proporción"
          lista={d.tallas}
          vacia={TALLA}
          maximo={20}
          onCambio={(l) => cambiar('tallas', l)}
          ayuda="La proporción real y las unidades cortadas de cada talla se llenan en la hoja de corte, al final del proceso."
          columnas={[
            { campo: 'talla', titulo: 'Talla', max: 20 },
            { campo: 'proporcion', titulo: 'Proporción', max: 60, ejemplo: 'Ej.: 1 1/2' },
          ]}
        />
        <TablaFicha
          titulo="Insumos"
          lista={d.insumos}
          vacia={INSUMO}
          maximo={40}
          onCambio={(l) => cambiar('insumos', l)}
          ayuda="Las columnas de talla son las de la tabla de tallas."
          columnas={[
            { campo: 'insumo', titulo: 'Insumo', max: 120, ejemplo: 'Ej.: Elástico' },
            { campo: 'medida', titulo: 'Medida' },
            { campo: 'cantidad', titulo: 'Cant. por prenda' },
            ...columnasTalla,
          ]}
        />
        <TablaFicha
          titulo="Telas"
          lista={d.telas}
          vacia={TELA}
          maximo={20}
          onCambio={(l) => cambiar('telas', l)}
          ayuda="Las telas que llevan el nombre del inventario se ponen solas en la hoja de corte. Capas, metros extendidos, retazos y faltantes salen de la hoja de corte."
          columnas={[
            { campo: 'tela', titulo: 'Tela', max: 120, ejemplo: 'Ej.: JACQUARD' },
            { campo: 'color', titulo: 'Color' },
            { campo: 'ancho', titulo: 'Ancho', max: 20, corta: true },
            { campo: 'largoTrazo', titulo: 'Largo trazo', max: 20, corta: true },
            { campo: 'promedioTeorico', titulo: 'Promedio teórico', max: 20, corta: true },
            ...(verPrecios
              ? [
                  { campo: 'precio', titulo: 'Precio ($)', max: 30, corta: true },
                  { campo: 'fechaEntrada', titulo: 'Fecha entrada', max: 30, corta: true },
                  { campo: 'factura', titulo: 'N° factura', max: 40, corta: true },
                ]
              : []),
          ]}
        />
      </div>

      <div className="tarjeta">
        <h2 className="paso"><span>3</span> Dibujos y muestras</h2>
        {d.imagenes.length > 0 && (
          <div className="imagenes-ficha">
            {d.imagenes.map((img) => (
              <figure key={img.url}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={NOMBRE_IMAGEN[img.tipo]} />
                <figcaption>
                  {NOMBRE_IMAGEN[img.tipo]}
                  <button type="button" className="quitar-trazo" aria-label={`Quitar ${NOMBRE_IMAGEN[img.tipo]}`}
                    onClick={() => cambiar('imagenes', d.imagenes.filter((x) => x.url !== img.url))}>✕</button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        <div className="rejilla">
          <ElegirImagen tipo="frente" entrada={entradaFrente} actuales={d.imagenes.some((i) => i.tipo === 'frente')} />
          <ElegirImagen tipo="espalda" entrada={entradaEspalda} actuales={d.imagenes.some((i) => i.tipo === 'espalda')} />
          <ElegirImagen tipo="muestra" multiple entrada={entradaMuestra} />
        </div>
      </div>

      <div className="tarjeta">
        <p className="nota" style={{ marginTop: 0 }}>
          {inicial?.archivo
            ? 'Esta ficha viene del Excel de Diseño: si lo vuelven a guardar, lo del Excel reemplaza lo que se cambie aquí.'
            : 'Las fichas que Diseño guarda en su carpeta llegan solas; esta es para escribir una a mano.'}
        </p>
        <button type="submit" className="grande" disabled={enviando}>{enviando ? 'Guardando…' : textoBoton}</button>
      </div>
    </form>
  );
}
