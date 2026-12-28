'use client';

import { iniciarOrdenTrabajoAction } from '@/modules/ordenes-trabajo/actions';

/** Inicia una orden de trabajo pendiente. Pregunta antes, para que un clic por error no la arranque. */
export default function BotonIniciar({ orden, className, children }) {
  return (
    <form
      action={iniciarOrdenTrabajoAction}
      onSubmit={(e) => {
        if (!window.confirm(`¿Seguro que quieres iniciar la OP ${orden.op} (ref. ${orden.referencia})?`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={orden.id} />
      <button type="submit" className={className}>{children}</button>
    </form>
  );
}
