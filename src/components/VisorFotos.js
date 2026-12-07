'use client';

import { useEffect, useState } from 'react';

/**
 * Visor de fotos: al hacer clic (o tocar) cualquier foto dentro de la página,
 * se abre en grande encima de la misma página. Funciona con todas las fotos sin
 * tener que cambiar cada pantalla.
 * También abre en grande los códigos QR (elementos con la clase "qr-ampliable").
 * No se activa en las tarjetas de Pedidos (ahí el clic abre el pedido) ni en
 * imágenes marcadas con data-sin-visor.
 */

/** Convierte el SVG de un QR en una imagen grande para el visor. */
function svgComoImagen(svg) {
  const copia = svg.cloneNode(true);
  copia.setAttribute('width', '800');
  copia.setAttribute('height', '800');
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(copia.outerHTML)}`;
}
export default function VisorFotos() {
  const [foto, setFoto] = useState(null); // { src, alt, esQr }
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    function alHacerClic(e) {
      const qr = e.target.closest?.('main .qr-ampliable');
      const svg = qr?.querySelector('svg');
      if (svg) {
        e.preventDefault();
        setZoom(false);
        setFoto({ src: svgComoImagen(svg), alt: qr.dataset.titulo || 'Código QR', esQr: true });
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
        <img
          src={foto.src}
          alt={foto.alt}
          onClick={() => setZoom((z) => !z)}
          title={zoom ? 'Clic para reducir' : 'Clic para ampliar'}
        />
      </div>
      {foto.alt && <div className="visor-texto">{foto.alt}</div>}
      <div className="visor-ayuda">{zoom ? 'Clic en la foto para reducir' : 'Clic en la foto para ampliar'} · Esc o ✕ para cerrar</div>
    </div>
  );
}
