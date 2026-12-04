// Se muestra al instante mientras carga la siguiente sección (Next.js lo usa automáticamente).
export default function Cargando() {
  return (
    <div className="cargando" role="status" aria-live="polite">
      <div className="barra-carga" />
      <div className="esqueleto titulo" />
      <div className="esqueleto linea-corta" />
      <div className="tarjeta">
        <div className="esqueleto" />
        <div className="esqueleto" />
        <div className="esqueleto linea-corta" />
      </div>
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
