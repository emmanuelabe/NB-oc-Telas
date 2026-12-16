'use client';

import { useEffect, useState } from 'react';
import { ImprimirEnBrother, datosEtiqueta } from './BotonImprimir';

/**
 * Visor de fotos: al hacer clic (o tocar) cualquier foto dentro de la página,
 * se abre en grande encima de la misma página. Funciona con todas las fotos sin
 * tener que cambiar cada pantalla.
 * También abre en grande los códigos QR (elementos con la clase "qr-ampliable"). Si el QR es de una
 * etiqueta de rollo (o trae una oculta, como en la tabla del inventario), se ve la etiqueta completa
 * en grande, igual a la impresa: QR, tela, color, ID, metros y código de barras.
 * No se activa en las tarjetas de Pedidos (ahí el clic abre el pedido) ni en
 * imágenes marcadas con data-sin-visor.
 */

/** Convierte el SVG de un QR (o de un código de barras) en una imagen grande para el visor. */
function svgComoImagen(svg, ancho = 800, alto = 800) {
  const copia = svg.cloneNode(true);
  copia.setAttribute('width', String(ancho));
  copia.setAttribute('height', String(alto));
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(copia.outerHTML)}`;
}

/**
 * Copia de la etiqueta para el visor, con su QR y su código de barras (si la etiqueta vino sin los
 * dibujos, se toman los del mismo elemento). Devuelve el HTML (es contenido de la misma página).
 */
function copiaEtiqueta(etiqueta, svgQr, svgBarras) {
  const copia = etiqueta.cloneNode(true);
  const qr = copia.querySelector('.qr');
  if (qr && !qr.querySelector('svg') && svgQr) qr.append(svgQr.cloneNode(true));
  const barras = copia.querySelector('.barras');
  if (barras && !barras.querySelector('svg') && svgBarras) barras.append(svgBarras.cloneNode(true));
  copia.querySelectorAll('.qr-ampliable').forEach((el) => el.classList.remove('qr-ampliable'));
  return copia.outerHTML;
}

/** Cuánto se agranda la etiqueta (96 × 62 mm ≈ 363 × 235 px) para llenar la pantalla. */
const zoomEtiqueta = () => Math.min((window.innerWidth - 40) / 363, (window.innerHeight * 0.78) / 235);
export default function VisorFotos({ puedeImprimir = false }) {
  const [foto, setFoto] = useState(null); // { src, alt, esQr, etiqueta }
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    function alHacerClic(e) {
      const qr = e.target.closest?.('main .qr-ampliable');
      const etiqueta = qr ? qr.closest('.etiqueta-qr') ?? qr.querySelector('.etiqueta-qr') : null;
      const caja = etiqueta?.contains(qr) ? etiqueta : qr;
      const svgs = caja ? [...caja.querySelectorAll('svg')] : [];
      const svgQr = svgs.find((s) => !s.closest('.barras'));
      const svgBarras = svgs.find((s) => s.closest('.barras'));
      if (etiqueta) {
        e.preventDefault();
        setZoom(false);
        setFoto({
          etiqueta: copiaEtiqueta(etiqueta, svgQr, svgBarras),
          // Para reimprimir solo esta etiqueta en la Brother.
          datos: etiqueta.dataset.codigo ? datosEtiqueta(etiqueta) : null,
          alt: qr.dataset.titulo || 'Etiqueta del rollo',
          esQr: true,
        });
        return;
      }
      if (svgQr) {
        e.preventDefault();
        setZoom(false);
        setFoto({ src: svgComoImagen(svgQr), alt: qr.dataset.titulo || 'Código QR', esQr: true });
        return;
      }
      const img = e.target.closest?.('main img');
      if (!img || img.closest('.tarjeta-pedido, [data-sin-visor], .visor')) return;
      e.preventDefault(); // evita abrir la foto en otra pestaña
      setZoom(false);
      setFoto({ src: img.currentSrc || img.src, alt: img.alt });
    }
    document.addEventListener('click', alHacerClic);
    return () => document.removeEventListener('click', alHacerClic);
  }, []);

  useEffect(() => {
    if (!foto) return;
    const alPresionar = (e) => e.key === 'Escape' && setFoto(null);
    document.addEventListener('keydown', alPresionar);
    document.body.style.overflow = 'hidden'; // la página de fondo no se mueve
    return () => {
      document.removeEventListener('keydown', alPresionar);
      document.body.style.overflow = '';
    };
  }, [foto]);

  if (!foto) return null;

  return (
    <div className="visor" role="dialog" aria-modal="true" aria-label={foto.alt || 'Foto'} onClick={() => setFoto(null)}>
      <button type="button" className="visor-cerrar" aria-label="Cerrar" onClick={() => setFoto(null)}>✕</button>
      <div className={`visor-contenido ${zoom ? 'ampliada' : ''} ${foto.esQr ? 'visor-qr' : ''}`} onClick={(e) => e.stopPropagation()}>
        {foto.etiqueta ? (
          <div className="visor-etiqueta" style={{ zoom: zoomEtiqueta() }} dangerouslySetInnerHTML={{ __html: foto.etiqueta }} />
        ) : (
          <img
            src={foto.src}
            alt={foto.alt}
            onClick={() => setZoom((z) => !z)}
            title={zoom ? 'Clic para reducir' : 'Clic para ampliar'}
          />
        )}
      </div>
      {foto.alt && <div className="visor-texto">{foto.alt}</div>}
      {puedeImprimir && foto.datos && (
        <div className="visor-imprimir" onClick={(e) => e.stopPropagation()}>
          <ImprimirEnBrother obtenerEtiquetas={() => [foto.datos]} textoBoton="Imprimir esta etiqueta en la Brother" />
        </div>
      )}
      <div className="visor-ayuda">{foto.etiqueta ? '' : `${zoom ? 'Clic en la foto para reducir' : 'Clic en la foto para ampliar'} · `}Esc o ✕ para cerrar</div>
    </div>
  );
}
