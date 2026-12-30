'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatoMoneda } from '@/lib/formato';
import { calcularSubtotal, redondear, normalizarColor } from '@/lib/reglas';
import CampoNumero from '@/components/CampoNumero';

let siguienteClave = 0;
const nuevaLinea = () => ({
  clave: ++siguienteClave,
  referencia: '',
  color: '',
  nombre: '',
  metraje: '',
  precioUnitario: '',
  composicion: '',
  ancho: '',
  foto: null,
  preview: null,
});

// La acción de guardar llega desde la página (servidor) como prop.
export default function OrdenForm({ proveedores, telas, hoy, crearOrden, sugeridas = [], proveedorSugerido = '' }) {
  const router = useRouter();
  const [enviando, iniciarTransicion] = useTransition();
  const [proveedorId, setProveedorId] = useState(proveedorSugerido);
  const [fecha, setFecha] = useState(hoy);
  const [observaciones, setObservaciones] = useState('');
  const [lineas, setLineas] = useState(() => (sugeridas.length ? sugeridas.map((x) => ({ ...nuevaLinea(), ...x })) : [nuevaLinea()]));
  const [errores, setErrores] = useState([]);
  const alertaRef = useRef(null);

  // Una tela se identifica por referencia + color.
  const clave = (ref, color) => `${String(ref).trim().toUpperCase()}|${normalizarColor(color) ?? ''}`;
  const telasPorClave = useMemo(() => new Map(telas.map((t) => [`${t.referencia}|${t.color ?? ''}`, t])), [telas]);
  const buscarTela = (ref, color) => telasPorClave.get(clave(ref, color));
  // Primera tela con esa referencia (para tomar su nombre si el color es nuevo).
  const buscarReferencia = (ref) => telas.find((t) => t.referencia === String(ref).trim().toUpperCase());
  const coloresDe = (ref) => telas.filter((t) => t.referencia === String(ref).trim().toUpperCase() && t.color).map((t) => t.color);
  const referenciasUnicas = useMemo(() => {
    const vistas = new Map();
    for (const t of telas) if (!vistas.has(t.referencia)) vistas.set(t.referencia, t.nombre);
    return [...vistas.entries()];
  }, [telas]);

  // Libera las vistas previas de fotos al salir de la página.
  const lineasRef = useRef(lineas);
  lineasRef.current = lineas;
  useEffect(() => () => lineasRef.current.forEach((l) => l.preview && URL.revokeObjectURL(l.preview)), []);

  useEffect(() => {
    if (errores.length) alertaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [errores]);

  const actualizar = (clave, campo, valor) =>
    setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, [campo]: valor } : l)));

  const cambiarFoto = (clave, archivo) =>
    setLineas((ls) =>
      ls.map((l) => {
        if (l.clave !== clave) return l;
        if (l.preview) URL.revokeObjectURL(l.preview);
        return { ...l, foto: archivo ?? null, preview: archivo ? URL.createObjectURL(archivo) : null };
      }),
    );

  const agregarLinea = () => setLineas((ls) => [...ls, nuevaLinea()]);
  const quitarLinea = (clave) =>
    setLineas((ls) => {
      const linea = ls.find((l) => l.clave === clave);
      if (linea?.preview) URL.revokeObjectURL(linea.preview);
      return ls.filter((l) => l.clave !== clave);
    });

  function enviar(evento) {
    evento.preventDefault();
    setErrores([]);

    const formData = new FormData();
    formData.append(
      'datos',
      JSON.stringify({
        proveedorId,
        fecha,
        observaciones,
        lineas: lineas.map(({ referencia, color, nombre, metraje, precioUnitario, composicion, ancho }) => ({
          referencia,
          color,
          nombre,
          metraje,
          precioUnitario,
          composicion,
          ancho,
        })),
      }),
    );
    lineas.forEach((l, i) => l.foto && formData.append(`foto_${i}`, l.foto));

    iniciarTransicion(async () => {
      const respuesta = await crearOrden(formData);
      if (respuesta?.ok) {
        router.push(`/ordenes/${respuesta.id}?creada=1`);
        router.refresh();
      } else {
        setErrores(respuesta?.errores ?? ['Ocurrió un error inesperado']);
      }
    });
  }

  return (
    <form onSubmit={enviar}>
      {errores.length > 0 && (
        <div className="alerta error" ref={alertaRef}>
          <strong>Revisa lo siguiente:</strong>
          <ul>{errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <div className="tarjeta">
        <h2 className="paso"><span>1</span> Datos de la orden</h2>
        <p className="ayuda">¿A quién le compras y para cuándo necesitas la tela?</p>
        <div className="rejilla">
          <div className="campo">
            <label htmlFor="proveedor">Proveedor *</label>
            <select id="proveedor" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)} required>
              <option value="">Selecciona…</option>
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="fecha">Fecha de la orden *</label>
            <input id="fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
          </div>
        </div>
        <div className="campo">
          <label htmlFor="observaciones">Observaciones (opcional)</label>
          <textarea id="observaciones" rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} maxLength={1000} />
        </div>
      </div>

      <div className="tarjeta">
        <h2 className="paso"><span>2</span> Telas que vas a pedir</h2>
        <p className="ayuda">
          Escribe la referencia y el color: si la tela ya existe, se completa sola. Si es nueva, escribe su nombre y sube
          una foto.
          Usa <strong>+ Agregar otra tela</strong> si el pedido trae varias.
        </p>
        <datalist id="referencias-telas">
          {referenciasUnicas.map(([ref, nombre]) => (
            <option key={ref} value={ref}>{nombre}</option>
          ))}
        </datalist>

        {lineas.map((linea, i) => {
          const existente = buscarTela(linea.referencia, linea.color);
          const mismaReferencia = existente ?? buscarReferencia(linea.referencia);
          const colores = coloresDe(linea.referencia);
          // Si la referencia ya existe en colores y aún no se escoge uno, hay que escogerlo.
          const faltaColor = !existente && colores.length > 0 && !linea.color.trim();
          // Foto: la que se subió, la de la tela escogida o, mientras no se escoge color, la de la referencia.
          const fotoMostrada =
            linea.preview ??
            existente?.fotoUrl ??
            (linea.color.trim() ? null : telas.find((t) => t.referencia === linea.referencia.trim().toUpperCase() && t.fotoUrl)?.fotoUrl) ??
            null;
          return (
            <div className="linea" key={linea.clave}>
              <div className="foto">
                {fotoMostrada ? <img src={fotoMostrada} alt="Foto de la tela" /> : <div className="sin-foto">Sin foto</div>}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label={`Foto de la tela ${i + 1}`}
                  onChange={(e) => cambiarFoto(linea.clave, e.target.files?.[0])}
                />
              </div>

              <div>
                <div className="titulo">
                  <strong>Tela {i + 1}</strong>
                  {lineas.length > 1 && (
                    <button type="button" className="peligro pequeno" onClick={() => quitarLinea(linea.clave)}>
                      Quitar
                    </button>
                  )}
                </div>
                <div className="rejilla">
                  <div className="campo">
                    <label>Referencia *</label>
                    <input
                      list="referencias-telas"
                      value={linea.referencia}
                      onChange={(e) => actualizar(linea.clave, 'referencia', e.target.value)}
                      required
                    />
                    {linea.referencia.trim() && (
                      <div className="nota">
                        {existente
                          ? 'Tela registrada'
                          : mismaReferencia
                            ? 'Color nuevo de una tela registrada: se creará'
                            : 'Referencia nueva: se creará la tela'}
                      </div>
                    )}
                  </div>
                  <div className="campo">
                    <label>Color {colores.length > 0 ? '*' : <span className="opcional">(opcional)</span>}</label>
                    <input
                      list={`colores-${linea.clave}`}
                      value={linea.color}
                      maxLength={60}
                      placeholder="Ej.: Azul"
                      required={faltaColor}
                      onChange={(e) => actualizar(linea.clave, 'color', e.target.value)}
                    />
                    {faltaColor && (
                      <div className="opciones-color" style={{ marginTop: '.3rem' }}>
                        {colores.map((c) => (
                          <button key={c} type="button" className="pequeno secundario" onClick={() => actualizar(linea.clave, 'color', c)}>
                            {c}
                          </button>
                        ))}
                      </div>
                    )}
                    <datalist id={`colores-${linea.clave}`}>
                      {colores.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                  <div className="campo">
                    <label>Nombre de la tela {mismaReferencia ? '' : '*'}</label>
                    <input
                      value={mismaReferencia ? mismaReferencia.nombre : linea.nombre}
                      onChange={(e) => actualizar(linea.clave, 'nombre', e.target.value)}
                      readOnly={Boolean(mismaReferencia)}
                      required={!mismaReferencia}
                    />
                  </div>
                  <div className="campo">
                    <label>Metraje (m) *</label>
                    <CampoNumero min="0.01" value={linea.metraje}
                      alCambiar={(v) => actualizar(linea.clave, 'metraje', v)} required />
                  </div>
                  <div className="campo">
                    <label>Precio por metro *</label>
                    <CampoNumero min="0" value={linea.precioUnitario}
                      alCambiar={(v) => actualizar(linea.clave, 'precioUnitario', v)} required />
                  </div>
                  <div className="campo">
                    <label>Composición <span className="opcional">(opcional)</span></label>
                    <input
                      value={linea.composicion}
                      maxLength={200}
                      placeholder="Ej.: 95% algodón 5% elastano"
                      onChange={(e) => actualizar(linea.clave, 'composicion', e.target.value)}
                    />
                  </div>
                  <div className="campo">
                    <label>Ancho (m) <span className="opcional">(opcional)</span></label>
                    <CampoNumero min="0.01" max="10" placeholder="Ej.: 1,50"
                      value={linea.ancho} alCambiar={(v) => actualizar(linea.clave, 'ancho', v)} />
                  </div>
                  <div className="campo">
                    <label>Subtotal (metraje × precio)</label>
                    <input value={formatoMoneda(calcularSubtotal(linea.metraje, linea.precioUnitario))} readOnly tabIndex={-1} />
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        <button type="button" className="secundario" onClick={agregarLinea}>+ Agregar otra tela</button>
      </div>

      <div className="tarjeta">
        <h2 className="paso"><span>3</span> Revisa y guarda</h2>
        <div className="resumen-final">
          <span>{lineas.length} tela{lineas.length === 1 ? '' : 's'}</span>
          <span>
            Valor total a pagar:{' '}
            <strong>{formatoMoneda(redondear(lineas.reduce((s, l) => s + calcularSubtotal(l.metraje, l.precioUnitario), 0)))}</strong>
          </span>
        </div>
        <button type="submit" className="grande" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar orden de compra'}</button>
      </div>
    </form>
  );
}
