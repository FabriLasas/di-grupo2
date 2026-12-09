-- Login con Google: las cuentas de Google no tienen clave y completan el teléfono después.
ALTER TABLE "User" ALTER COLUMN "telefono" SET DEFAULT '';
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN "googleId" TEXT;
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");
