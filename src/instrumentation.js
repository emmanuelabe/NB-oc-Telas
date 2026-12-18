// Se ejecuta una vez al prender el servidor.
export async function register() {
  // La cola de impresión de etiquetas corre en el servidor de Node (no en el middleware).
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { iniciarColaImpresion } = await import('./modules/etiquetas/cola');
    await iniciarColaImpresion();
    // Notificaciones push de fichas técnicas nuevas (Administrador y Cortes).
    const { iniciarAvisosPush } = await import('./modules/fichas-nuevas/push');
    iniciarAvisosPush();
  }
}
