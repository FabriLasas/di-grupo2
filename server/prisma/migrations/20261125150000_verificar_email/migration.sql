-- Verificación de email y recuperación de clave por links de un solo uso.
CREATE TYPE "TipoToken" AS ENUM ('verificar_email', 'recuperar_clave');

ALTER TABLE "User" ADD COLUMN "emailVerificadoEn" TIMESTAMP(3);

CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipo" "TipoToken" NOT NULL,
    "hash" TEXT NOT NULL,
    "vence" TIMESTAMP(3) NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AuthToken_hash_key" ON "AuthToken"("hash");
CREATE INDEX "AuthToken_userId_tipo_idx" ON "AuthToken"("userId", "tipo");
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- El personal y las cuentas de Google ya tienen el email comprobado
UPDATE "User" SET "emailVerificadoEn" = CURRENT_TIMESTAMP WHERE "rol" <> 'cliente' OR "googleId" IS NOT NULL;
