# Nauty Blue · Órdenes de compra de telas

Aplicación web para registrar y buscar órdenes de compra (OC) de telas.

**Tecnologías:** Next.js 15 (JavaScript) · React 19 · Prisma · PostgreSQL (puerto 5432) · Zod

## Qué hace

- **Login** con usuarios y roles (Administrador / Usuario).
- **Proveedores:** crear, editar, activar o desactivar. Cada proveedor necesita al menos un teléfono o un correo, y la base de datos también lo exige.
- **Órdenes de compra:** proveedor, fecha de la orden, fecha programada, observaciones y **varias telas por orden**. Cada tela lleva referencia, nombre, metraje (m), precio por metro, subtotal (metraje × precio) y foto. El **valor total a pagar** se calcula automáticamente como la suma de los subtotales.
  - Si la referencia ya existe, se completan el nombre y la foto automáticamente.
  - Si es nueva, la tela se crea al guardar la orden.
- **Buscador** de órdenes: primero se escoge *cómo* buscar — **número de OC**, **fecha de compra** (cuando se hizo la orden), **fecha de llegada** (programada), **referencia** de tela o **proveedor** — y aparecen solo esos campos. Con paginación.
- **Estados** de la orden: Pendiente (por llegar), Pendiente por verificación, Recibida, **Recibida parcialmente**, Devuelta y Anulada.
  - Al verificar: si **todo cuadra** (todas las telas aceptadas y dentro de la tolerancia) el pedido queda **Recibida automáticamente**. Si algo no cuadra, el verificador **debe** escoger *Devuelta* (con justificación) o *Pendiente por verificación* (llegó mal y aún no se decide).
  - **Recibida parcialmente:** unas telas se aceptan y otras se devuelven. Exige justificación (por qué solo se reciben algunas). Solo se paga lo recibido.
  - Cambio manual (siempre con justificación): *Pendiente* → *Anulada* (solo los pendientes se pueden anular); *Pendiente por verificación* → *Recibida*, *Recibida parcialmente* o *Devuelta*. **Recibida, Recibida parcialmente, Devuelta y Anulada son permanentes.** Las reglas están en `TRANSICIONES_MANUALES` (`src/lib/formato.js`).
- **Pedidos:** un apartado (pestaña) por estado — Pendientes, Por verificar, Recibidos, Devueltos y Anulados — con su contador. Cada pedido se muestra como tarjeta con sus telas, fechas, metros, valor y última acción. Cada estado muestra la **fecha y hora** del movimiento, quién lo hizo y su justificación.
- **Hora de llegada automática:** al registrar la verificación se guarda la fecha y hora exactas (no se digitan).
- **Recepción y pago** (en el detalle de cada pedido verificado): telas recibidas, telas no recibidas con su motivo, valor total del pedido completo y **valor a pagar** (solo lo recibido = Σ metros pedidos × precio por metro de las telas recibidas). La regla está en `calcularPago` (`src/lib/reglas.js`).
- **Catálogo de telas** (en *Telas e inventario*) con fotos: se pueden **agregar** y **deshabilitar** telas (Administrador y Compras; una tela deshabilitada conserva su historial pero no se puede usar en nuevas órdenes), buscar mientras se escribe y, si eres administrador, cambiar la foto.
- **Composición y ancho:** cada tela de la orden de compra puede llevar su **composición** (ej. 95% algodón 5% elastano) y su **ancho en metros** (ej. 1,50). Son opcionales. Se ven en el detalle de la orden y en la verificación.
- **Fecha de entrada:** se pone **sola** el día en que el pedido queda **recibido** (al terminar la verificación, o al pasar de *Pendiente por verificación* a recibido); no se escribe al crear la orden. En la base de datos es la columna `fecha_programada`.
- **Códigos QR (solo en la verificación y en Telas):**
  - **Verificación:** cada tela del pedido muestra su QR (`NB-PED:<id de la línea>`, distingue referencia, color y pedido; se amplía al tocarlo) y el botón **🏷 Ver e imprimir QR de las telas** abre la hoja de etiquetas (antes de verificar: N etiquetas por tela; ya verificada: una por rollo recibido). Al escanearlo se ve la tela y ese pedido.
  - **Telas:** cada color tiene su propio QR (`NB-COLOR:<id de la tela>`), con **🏷 Imprimir QR** (`/telas/<id>/qr`). Al escanearlo se ve la tela y su último pedido.
- **Escáner (prueba):** en **Telas → 📷 Escáner** (`/telas/escanear`) se escanea con la **cámara del celular** o con una **pistola lectora** (escribe el código en el campo y da Enter; en el computador el campo queda listo solo). Cada escaneo **se guarda en la base de datos** (tabla `escaneos_rollo`: tela, pedido, fecha, hora y usuario) y muestra una **ficha con la tela** (referencia, color, foto, composición, ancho) **y su pedido** (N° OC, estado, proveedor, fechas, metraje y precio pedidos, y la llegada: fecha, quién verificó, resultado, rollos y metros). Se puede quitar un escaneo desde "Últimos escaneos".
  - **Cámara del celular:** el navegador solo permite la cámara con `https://`. Arranca con `npm run dev:https` (crea un certificado de prueba) y en el celular abre `https://IP-DEL-PC:3000`; acepta el aviso de seguridad (Avanzado → Continuar). Lee el QR con el lector del navegador o con la librería `jsqr`.
- **Telas:** una tela es **referencia + color** (ej. JACQUARD · Azul; la combinación es única). Las telas se agrupan por nombre (ej. Jacquard): al escoger una se ven sus **colores** (con foto, cambiar foto y habilitar/deshabilitar) y sus **pedidos**, y se puede filtrar por color. En la orden de compra cada tela lleva referencia, color (opcional) y nombre; si la referencia ya existe en otro color, se crea el color nuevo con el mismo nombre.
- **Foto de llegada:** al verificar, el verificador puede subir una foto de cómo llegó cada tela (evidencia). Se ve en el detalle de la orden y en Devoluciones.
- **Recepción de pedidos (rol Verificador):** el verificador solo ve los pedidos por llegar. Registra la fecha de llegada y, por cada tela, los metros **rollo por rollo**. El sistema compara lo pedido contra lo llegado con una **tolerancia de ±20 %** (si se piden 200 m, se acepta entre 160 y 240 m). Fuera de ese rango la tela **se debe devolver**. Cada devolución lleva un **motivo** y sus **razones**. Al guardar, la orden pasa a *Recibida*.
- **Devoluciones:** página con los pedidos devueltos, su justificación, quién los devolvió y el detalle de cada tela.
- **Contraseñas:** nadie puede ver las contraseñas (se guardan cifradas con bcrypt). Si alguien olvida la suya, un administrador usa **Restablecer contraseña** en Usuarios y le da una temporal; al entrar, el sistema obliga a cambiarla. Los usuarios nuevos también cambian su contraseña inicial la primera vez. El administrador puede cambiar la suya desde Usuarios (enlace en su propia fila).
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

`npm run dev` usa **Turbopack** (compila más rápido). Si algo fallara con él, usa `npm run dev:lento`.

Para producción (mucho más rápido al navegar): `npm run build` y luego `npm start`.

## Pensado para que sea fácil de usar

- El menú resalta la sección en la que estás.
- Cada página tiene una frase corta que explica para qué sirve.
- Los formularios largos (nueva orden y verificación) están divididos en **pasos numerados**.
- Al guardar aparece un mensaje de confirmación, y las páginas vacías dicen qué hacer.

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
- El **número de OC** es el prefijo del proveedor + un consecutivo propio de ese proveedor: *Fatelares (FAT)* → FAT-0001, FAT-0002… El prefijo se genera solo con las primeras letras del nombre (se puede cambiar) y el número queda guardado al crear la orden.
- Las referencias de tela se guardan en MAYÚSCULAS para evitar duplicados.
- Las fotos aceptan JPG, PNG o WEBP de hasta 5 MB.

## Pendiente para más adelante

- Código QR por tela (un solo código para todos los rollos de la misma tela) y escaneo en la recepción. La tabla `recepciones_rollos` ya guarda cada rollo por separado, así que el QR se puede agregar sin rehacer nada.
