-- Temporada: rol de vendedora, quien vendio cada venta del local y retiros/gastos
-- de caja. Solo agrega (un valor de enum, una columna opcional y una tabla nueva):
-- no modifica ni borra datos existentes.

-- AlterEnum
ALTER TYPE "AdminRole" ADD VALUE 'VENDEDOR';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "sellerName" TEXT;

-- CreateTable
CREATE TABLE "CashMovement" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "note" TEXT NOT NULL,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CashMovement_sessionId_idx" ON "CashMovement"("sessionId");

-- AddForeignKey
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CashRegisterSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
