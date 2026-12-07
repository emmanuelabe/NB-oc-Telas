import { redirect } from 'next/navigation';

// El QR ahora es por color: cada color de la tela tiene el suyo (en Telas → la tela).
export default async function QrTipoPage({ params }) {
  const { slug } = await params;
  redirect(`/telas?tipo=${encodeURIComponent(slug)}`);
}
