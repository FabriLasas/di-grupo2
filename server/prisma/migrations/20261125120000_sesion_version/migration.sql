-- Versión de sesión: subirla invalida todas las cookies emitidas para ese usuario.
ALTER TABLE "User" ADD COLUMN "sesionVersion" INTEGER NOT NULL DEFAULT 0;
