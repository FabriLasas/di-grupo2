-- Baja de usuarios del local y de variantes sin borrar el historial
ALTER TABLE "User" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Variant" ADD COLUMN "activa" BOOLEAN NOT NULL DEFAULT true;
