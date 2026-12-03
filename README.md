# Nauty Blue · Órdenes de compra de telas

Aplicación web para registrar y buscar órdenes de compra (OC) de telas.

**Tecnologías:** Next.js 15 (JavaScript) · React 19 · Prisma · PostgreSQL (puerto 5432) · Zod

## Qué hace

- **Login** con usuarios y roles (Administrador / Usuario).
- **Proveedores:** crear, editar, activar o desactivar. Cada proveedor necesita al menos un teléfono o un correo, y la base de datos también lo exige.
- **Órdenes de compra:** proveedor, fecha de la orden, fecha programada, observaciones y **varias telas por orden**. Cada tela lleva referencia, nombre, metraje (m), precio por metro, subtotal (metraje × precio) y foto. El **valor total a pagar** se calcula automáticamente como la suma de los subtotales.
  - Si la referencia ya existe, se completan el nombre y la foto automáticamente.
  - Si es nueva, la tela se crea al guardar la orden.
- **Búsqueda** de órdenes por **referencia de tela**, **rango de fecha de la orden** y/o **rango de fecha programada**, con paginación.
- **Estados** de la orden: Pendiente (por llegar), Pendiente por verificación, Recibida, Devuelta y Anulada.
  - Al verificar: si **todo cuadra** (todas las telas aceptadas y dentro de la tolerancia) el pedido queda **Recibida automáticamente**. Si algo no cuadra, el verificador **debe** escoger *Devuelta* (con justificación) o *Pendiente por verificación* (llegó mal y aún no se decide).
  - Cambio manual: *Anulada* y *Devuelta* exigen justificación; *Devuelta* y *Pendiente por verificación* solo después de verificar; *Recibida* solo si se verificó y todo cuadró, **o** desde *Pendiente por verificación* con justificación obligatoria (cuando la empresa decide quedarse con el pedido aunque no cuadró). *Devuelta* es **permanente**.
- **Catálogo de telas** con fotos.
- **Recepción de pedidos (rol Verificador):** el verificador solo ve los pedidos por llegar. Registra la fecha de llegada y, por cada tela, los metros **rollo por rollo**. El sistema compara lo pedido contra lo llegado con una **tolerancia de ±20 %** (si se piden 200 m, se acepta entre 160 y 240 m). Fuera de ese rango la tela **se debe devolver**. Cada devolución lleva un **motivo** y sus **razones**. Al guardar, la orden pasa a *Recibida*.
- **Devoluciones:** página con los pedidos devueltos, su justificación, quién los devolvió y el detalle de cada tela.
- **Roles:** Administrador (todo), Compras (órdenes, proveedores, telas) y Verificador (solo pedidos por llegar).

## Instalación (primera vez)

Requisitos: Node.js 20 o superior y PostgreSQL instalado.

1. En pgAdmin crea una base de datos llamada `textil`.
2. Copia `.env.example` como `.env` y llena `DATABASE_URL` con tu usuario y contraseña de PostgreSQL. Cambia también `AUTH_SECRET` por una clave larga y aleatoria, y los datos del administrador.
3. En una terminal, dentro de la carpeta del proyecto:

```bash
npm install          # instala dependencias
npm run db:deploy    # crea las tablas (aplica las migraciones)
npm run db:seed      # crea el usuario administrador del .env
npm run dev          # inicia en http://localhost:3000
```

4. Entra con el correo y la contraseña de administrador que pusiste en `.env`.

Para producción: `npm run build` y luego `npm start`.

## Estructura del proyecto

```
prisma/
  schema.prisma          ← modelo de la base de datos
  migrations/            ← historial de cambios de la BD (no editar los ya aplicados)
  seed.js                ← crea el admin inicial
src/
  lib/                   ← utilidades compartidas (conexión BD, sesión, fotos, formatos)
  modules/               ← lógica de negocio, un módulo por funcionalidad
    proveedores/         validation.js · service.js · actions.js
    telas/
    ordenes-compra/
    usuarios/
    recepcion/           ← verificación de pedidos por rollos
  app/                   ← páginas (frontend)
    login/
    (app)/               ← páginas que requieren sesión
      ordenes/  proveedores/  telas/  usuarios/
    api/uploads/         ← sirve las fotos de telas
  middleware.js          ← protege todas las rutas con login
uploads/                 ← fotos subidas (se crea sola, no va a Git)
```

En cada módulo:
- `validation.js` define las reglas de los datos (Zod).
- `service.js` es el único lugar que habla con la base de datos.
- `actions.js` contiene las acciones que llama el frontend: verifican la sesión, validan y llaman al servicio.

## Cómo agregar una nueva funcionalidad sin romper nada

1. **Cambios a la base de datos:** edita `prisma/schema.prisma` y ejecuta
   `npm run db:migrate -- --name descripcion_del_cambio`.
   Esto crea una nueva migración. **Nunca** cambies tablas a mano en pgAdmin ni edites una migración ya aplicada.
2. Las columnas nuevas en tablas que ya tienen datos deben ser **opcionales** (`?`) o tener **valor por defecto** (`@default`), para no romper los registros existentes.
3. Crea un módulo nuevo en `src/modules/<nombre>/` con su `validation.js`, `service.js` y `actions.js`.
4. Crea las páginas en `src/app/(app)/<nombre>/` y agrega el enlace en `src/app/(app)/layout.js`.
5. Usa Git y haz un commit por cada cambio, para poder volver atrás si algo falla.

## Supuestos actuales (fáciles de cambiar)

- **Metraje** = metros · **Valor total a pagar** = Σ (metraje × precio por metro), calculado en el servidor.
- **Tolerancia de recepción:** ±20 %, definida en `src/lib/reglas.js` (se cambia en un solo lugar).
- El número de OC se muestra como `OC-00001` a partir del id.
- Las referencias de tela se guardan en MAYÚSCULAS para evitar duplicados.
- Las fotos aceptan JPG, PNG o WEBP de hasta 5 MB.

## Pendiente para más adelante

- Código QR por tela (un solo código para todos los rollos de la misma tela) y escaneo en la recepción. La tabla `recepciones_rollos` ya guarda cada rollo por separado, así que el QR se puede agregar sin rehacer nada.
