// Reporte de Confección de una referencia: sus datos, cada sesión (personas, horas y minutos) y el
// total de minutos que tomó. Lo usan la página para imprimir y el PDF.
import { formatoFechaHora } from '@/lib/formato';
import { diaDe, diaTexto, enHoras, ESTADOS_CONFECCION, horaTexto, minutosSesion, porPrenda, quedoAbierta, resumenConfeccion, TEJIDOS, TEXTO_DESCANSOS, textoMinutos, textoPorPrenda } from '@/lib/confeccion';
import { paraArchivo } from './comun';
import { encabezadoPdf, generarPdf, subtituloPdf, tablaPdf } from './pdf';

const NOMBRE = 'Reporte de confección';
const conHoras = (n) => [textoMinutos(n), enHoras(n) && `(${enHoras(n)})`].filter(Boolean).join(' ');

/** o: obtenerConfeccion (ya iniciada). */
export function reporteConfeccion(o, ahora = Date.now()) {
  const c = o.confeccion;
  const r = resumenConfeccion(c.sesiones, ahora);
  return {
    op: o.op,
    referencia: o.referencia,
    dibujo: o.dibujo,
    datos: [
      ['OP', o.op],
      ['Referencia', o.referencia],
      ['Tejido', TEJIDOS[c.tejido]],
      ['Categoría', c.categoria],
      ['Descripción', o.descripcion || '—'],
      ['Telas', o.telas.join(', ') || '—'],
      ['Prendas cortadas', String(o.unidades ?? '—')],
      ['Por talla', o.tallas.map((t) => `${t.talla}: ${t.total}`).join(' · ') || '—'],
      ['Estado', ESTADOS_CONFECCION[c.estado]],
      ['Terminada', c.terminadaEn ? formatoFechaHora(c.terminadaEn) : '—'],
    ],
    filas: c.sesiones.map((s) => {
      const m = minutosSesion(s, ahora);
      return {
        id: s.id,
        fecha: diaTexto(diaDe(s.inicio)),
        proceso: s.proceso.nombre,
        nota: s.nota,
        personas: s.personas,
        inicio: horaTexto(s.inicio),
        fin: s.fin ? horaTexto(s.fin) : quedoAbierta(s, ahora) ? 'Sin anotar' : 'En curso',
        descanso: m.descanso ? `${m.descanso} min` : '—',
        minutos: m.minutos,
        persona: m.persona,
      };
    }),
    procesos: r.porProceso,
    total: r.minutos,
    persona: r.persona,
    textoTotal: conHoras(r.minutos),
    textoPersona: conHoras(r.persona),
    porPrenda: textoPorPrenda(porPrenda(r.persona, o.unidades)),
    nota: `Los minutos no incluyen ${TEXTO_DESCANSOS}. Minutos-persona = minutos de la sesión × personas.`,
    generado: `Generado el ${formatoFechaHora(new Date(ahora))}`,
  };
}

export async function pdfConfeccion(d) {
  const minutos = { formato: '0', derecha: true };
  const pares = [];
  for (let i = 0; i < d.datos.length; i += 2) pares.push(d.datos.slice(i, i + 2));
  const rotulo = (t) => ({ text: t, bold: true, fontSize: 8.5, fillColor: '#F6EEF2' });
  const contenido = [
    encabezadoPdf({ nombreReporte: NOMBRE, contenidoTxt: `OP ${d.op} · Referencia ${d.referencia}`, notaTxt: d.generado }),
    {
      table: { widths: [82, '*', 82, '*'], body: pares.map((p) => p.flatMap(([t, v]) => [rotulo(t), { text: v, fontSize: 9 }])) },
      layout: { hLineColor: () => '#CCCCCC', vLineColor: () => '#CCCCCC', hLineWidth: () => 0.5, vLineWidth: () => 0.5, paddingTop: () => 3, paddingBottom: () => 3 },
    },
    subtituloPdf('Sesiones de trabajo'),
    tablaPdf({
      columnas: [
        { clave: 'fecha', titulo: 'Fecha', ancho: 10, fijo: true },
        { clave: 'proceso', titulo: 'Proceso', ancho: 22, valor: (f) => [f.proceso, f.nota].filter(Boolean).join(' · ') },
        { clave: 'personas', titulo: 'Personas', ancho: 8, ...minutos },
        { clave: 'inicio', titulo: 'Empezaron', ancho: 10, fijo: true },
        { clave: 'fin', titulo: 'Terminaron', ancho: 10, fijo: true },
        { clave: 'descanso', titulo: 'Descanso', ancho: 8, fijo: true, derecha: true },
        { clave: 'minutos', titulo: 'Minutos', ancho: 8, ...minutos },
        { clave: 'persona', titulo: 'Minutos-persona', ancho: 8, ...minutos },
      ],
      filas: d.filas,
      totales: { minutos: d.total, persona: d.persona },
      vacio: 'Todavía no hay sesiones.',
    }),
    d.procesos.length > 1 ? subtituloPdf('Por proceso') : null,
    d.procesos.length > 1
      ? tablaPdf({
          columnas: [
            { clave: 'nombre', titulo: 'Proceso', ancho: 24 },
            { clave: 'sesiones', titulo: 'Sesiones', ancho: 8, ...minutos },
            { clave: 'minutos', titulo: 'Minutos', ancho: 8, ...minutos },
            { clave: 'persona', titulo: 'Minutos-persona', ancho: 8, ...minutos },
          ],
          filas: d.procesos,
        })
      : null,
    {
      margin: [0, 14, 0, 0],
      table: {
        widths: ['*', '*', '*'],
        body: [
          ['Tiempo total de la referencia', 'Entre todas las personas', 'Por prenda'].map((t) => ({ text: t, fontSize: 8.5, alignment: 'center', color: '#6B6B6B', border: [true, true, true, false] })),
          [d.textoTotal, d.textoPersona, d.porPrenda].map((t) => ({ text: t, fontSize: 13, bold: true, alignment: 'center', border: [true, false, true, true] })),
        ],
      },
      layout: { hLineColor: () => '#EC008B', vLineColor: () => '#EC008B', hLineWidth: () => 1, vLineWidth: () => 1, paddingTop: () => 4, paddingBottom: () => 4 },
      unbreakable: true,
    },
    { text: d.nota, fontSize: 8, color: '#6B6B6B', margin: [0, 6, 0, 0] },
  ].filter(Boolean);
  return generarPdf({ nombreReporte: NOMBRE, asunto: `Confección OP ${d.op}`, contenido });
}

export const nombreArchivoConfeccion = (d) => `confeccion-OP-${paraArchivo(d.op)}-${paraArchivo(d.referencia)}.pdf`;
