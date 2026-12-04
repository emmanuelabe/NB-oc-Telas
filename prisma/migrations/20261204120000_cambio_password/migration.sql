-- Si es true, el usuario debe cambiar su contraseña al iniciar sesión
-- (contraseña temporal puesta por un administrador o usuario recién creado).
ALTER TABLE "usuarios" ADD COLUMN "debe_cambiar_password" BOOLEAN NOT NULL DEFAULT false;
