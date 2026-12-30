import { requerirRol } from '@/lib/auth';
import { PERIODOS } from '@/lib/consumo';
import { consumoParaCompras } from '@/modules/compras/consumo';
import { descarga, TIPO_EXCEL } from '@/modules/reportes/comun';
import { excelConsumo, nombreConsumo } from '@/modules/reportes/consumo';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  await requerirRol('ADMIN', 'USUARIO');
  const cada = new URL(request.url).searchParams.get('cada') ?? '';
  const clave = Object.hasOwn(PERIODOS, cada) ? cada : 'quincena';
  return descarga(await excelConsumo(await consumoParaCompras(clave)), nombreConsumo(clave), TIPO_EXCEL);
}
