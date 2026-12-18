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
- **Códigos QR:**
  - **QR de cada rollo** (`NB-ROLLO:<id>`): cada rollo tiene el suyo. Las etiquetas salen después de verificar el pedido (botón **🏷 Imprimir QR de los rollos** al guardar la verificación, y en el detalle de la orden). Al escanearlo **la primera vez** el rollo queda **registrado** en su tela; si se vuelve a escanear, **solo muestra su información** (no guarda nada).
  - **ID de cada rollo:** los rollos que llegaron en un pedido tienen ID `R-00012`; los de QR solicitado sin orden de compra, `SOC-00003`. El ID sale en la etiqueta, al escanear y en el apartado Rollos.
  - **QR solicitado sin OC** (`NB-SOC:<id>`, caso excepcional): en **Telas → (color) → 🏷 Imprimir QR sin OC** se escoge cuántos rollos, el metraje (opcional) y el motivo; cada rollo recibe su ID y su QR, marcado "QR solicitado sin OC". Al escanearlo la primera vez queda registrado en los rollos de la tela (tabla `rollos_sin_oc`).
  - **QR de la tela en un pedido** (`NB-PED:<id>`): en la verificación y en el detalle de la orden. Al escanearlo solo muestra esa tela en ese pedido.
  - **QR de la tela en su color** (`NB-COLOR:<id>`): en Telas (se amplía al tocarlo). Al escanearlo muestra la tela y su último pedido.
- **Escáner:** en **Telas → 📷 Escáner** (`/telas/escanear`), con la **cámara del celular** o una **pistola lectora** (escribe el código y da Enter). Muestra una ficha con la tela (referencia, color, foto, composición, ancho), el pedido (N° OC, estado, proveedor, fechas, metraje y precio) y la llegada; si es un rollo, también su número y metraje. Los registros se guardan en la tabla `escaneos_rollo` (uno por rollo como máximo) y se pueden quitar desde "Últimos rollos registrados".
- **Rollos de cada tela:** en **Telas**, al escoger una tela, el apartado **Rollos** lista los rollos registrados con su ID, color, número, metraje, pedido donde llegó (o "QR solicitado sin OC"), fecha y quién lo registró (se puede filtrar por color).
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

## Impresión de etiquetas en la Brother QL-800

Desde cualquier celular o PC, **Imprimir → Brother** guarda una solicitud en la base de datos. El
PC que tiene la Brother por USB la imprime sola en 1 o 2 segundos con el **agente de impresión**,
que no depende de que la app esté prendida y puede vigilar varias bases a la vez. Todo se sigue en
el menú **Impresiones**.

En el PC de la Brother (una sola vez, con Node 22.15 o más nuevo):

1. `git pull` en la carpeta del proyecto.
2. En el `.env` de esa carpeta, las bases que debe vigilar (nombres de variables del `.env` o la
   dirección `postgresql://…` completa, separadas por coma), por ejemplo:
   `IMPRESION_BASES=DATABASE_URL,RAILWAY_DATABASE_URL`
3. En el `.env` de cada app que corra en ese PC (desarrollo y producción): `COLA_IMPRESION=apagada`,
   para que solo el agente atienda la cola. Reiniciar la app.
4. `npm run impresion:instalar`: lo deja arrancando solo y oculto con Windows y lo prende de una vez.
   Lo que hace queda en `logs/agente-impresion.log`. Para quitarlo: `npm run impresion:quitar`.

Para probarlo sin impresora: `IMPRESION_SIMULAR=1` (marca las solicitudes como impresas sin
imprimir). En los PC que no tienen la Brother va `COLA_IMPRESION=apagada` y no se instala el agente.

## Copia de seguridad de la base de Railway

La base de Railway no guarda copias sola. En el PC que tenga `RAILWAY_DATABASE_URL` (o `DATABASE_URL`
apuntando a Railway) en el `.env` y PostgreSQL instalado:

- `npm run respaldo:railway` (o doble clic en `RESPALDAR-RAILWAY.bat`): deja un `.dump` en `C:\Dumesa\respaldos`
  (guarda los últimos 30). Las fotos y dibujos están dentro de la base, así que el archivo tiene todo.
- `npm run respaldo:programar`: lo deja corriendo solo todos los días a las 6:30 p. m.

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
