-- Foto del cierre de caja: efectivo esperado, diferencia, totales por medio
-- y quien cerro. Solo agrega columnas opcionales (vacias en las cajas viejas):
-- no modifica ni borra datos existentes.

-- AlterTable
ALTER TABLE "CashRegisterSession" ADD COLUMN     "closedByName" TEXT,
ADD COLUMN     "closingDifference" DECIMAL(10,2),
ADD COLUMN     "closingTotals" JSONB,
ADD COLUMN     "expectedCash" DECIMAL(10,2);
