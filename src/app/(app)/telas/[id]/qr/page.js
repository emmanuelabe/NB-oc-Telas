import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerTela } from '@/modules/telas/service';
import { qrColorSvg } from '@/lib/qr';
import { codigoQrColor, slugTipo } from '@/lib/reglas';
import EtiquetaQR from '@/components/EtiquetaQR';
import BotonImprimir from '@/components/BotonImprimir';

export const metadata = { title: 'QR de la tela · Nauty Blue' };

const texto = (v) => (typeof v === 'string' ? v : '');

/** QR de una tela en su color (referencia + color) para ver e imprimir. */
export default async function QrColorPage({ params, searchParams }) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const { id } = await params;
  const sp = await searchParams;
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();
  const tela = await obtenerTela(idNumero);
  if (!tela) notFound();

  const svg = await qrColorSvg(tela.id);
  const copias = Math.min(60, Math.max(1, parseInt(texto(sp.copias), 10) || 1));
  const titulo = `${tela.referencia}${tela.color ? ` · ${tela.color}` : ''}`;

  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>QR · {titulo}</h1>
        <Link href={`/telas?tipo=${slugTipo(tela.nombre)}`}>← Volver a la tela</Link>
      </div>

      <div className="tarjeta no-imprimir" style={{ textAlign: 'center' }}>
        <div
          className="qr-grande qr-ampliable"
          data-titulo={`QR de ${titulo}`}
          title="Toca para ver el QR en grande"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="nota">
          {tela.nombre} · contenido del código: <code>{codigoQrColor(tela.id)}</code>
        </p>
      </div>

      <form method="get" className="tarjeta filtros no-imprimir">
        <div className="campo">
          <label htmlFor="copias">¿Cuántas etiquetas imprimir?</label>
          <input id="copias" name="copias" type="number" min="1" max="60" defaultValue={copias} />
        </div>
        <button type="submit" className="secundario">Actualizar</button>
        <BotonImprimir />
      </form>

      <div className="hoja-etiquetas">
        {Array.from({ length: copias }, (_, i) => (
          <EtiquetaQR key={i} svg={svg} tipo={tela.referencia} color={tela.color} lineas={[tela.nombre]} />
        ))}
      </div>
    </>
  );
}
