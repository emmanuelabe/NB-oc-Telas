-- Fotos guardadas en la base de datos (antes solo en el disco del computador donde se subían).
-- Solo agrega una tabla: no cambia ni borra nada.

-- CreateTable
CREATE TABLE "imagenes" (
    "nombre" VARCHAR(60) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "datos" BYTEA NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imagenes_pkey" PRIMARY KEY ("nombre")
);

