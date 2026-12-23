// Calculo de una caja (lo usan la pantalla de cierre y el cierre guardado, asi dan igual):
// totales por medio, tarjeta separada como el posnet, transferencias para tildar,
// retiros/gastos y efectivo esperado.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { breakdown, readCardType, readDolares, readSplit, CARD_TYPES, type CardType } from "@/lib/payment-split";
import { netoMovimientos } from "@/lib/cashMovements";

export type TarjetaPorTipo = Record<CardType | "SIN_TIPO", number>;

// db: para calcular adentro de una transaccion (ej. al anular una venta de una caja cerrada).
export async function calcularCaja(sessionId: string, openingAmount: number, db: Prisma.TransactionClient = prisma) {
  const orders = await db.order.findMany({
    where: { cashRegisterSessionId: sessionId, status: { not: "CANCELLED" } },
    select: { id: true, orderNumber: true, createdAt: true, paymentMethod: true, paymentSplit: true, total: true, guestFirstName: true, guestLastName: true },
    orderBy: { createdAt: "asc" },
  });

  const totals = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, DOLARES: 0 };
  let usd = 0; // billetes de dolar que tiene que haber, aparte de los pesos
  const tarjetaPorTipo: TarjetaPorTipo = { DEBITO: 0, CREDITO_1: 0, CREDITO_3: 0, SIN_TIPO: 0 };
  const transferencias: { id: string; orderNumber: number; hora: Date; monto: number; cliente: string }[] = [];

  for (const o of orders) {
    const total = Number(o.total);
    const b = breakdown(o.paymentMethod, o.paymentSplit, total);
    totals.EFECTIVO += b.EFECTIVO;
    totals.TARJETA += b.TARJETA;
    totals.TRANSFERENCIA += b.TRANSFERENCIA;
    totals.DOLARES += b.DOLARES;
    if (b.DOLARES > 0) usd += readDolares(o.paymentSplit).usd;
    if (b.TARJETA > 0) tarjetaPorTipo[readCardType(o.paymentSplit) ?? "SIN_TIPO"] += b.TARJETA;
    if (b.TRANSFERENCIA > 0) {
      transferencias.push({
        id: o.id, orderNumber: o.orderNumber, hora: o.createdAt, monto: b.TRANSFERENCIA,
        cliente: [o.guestFirstName, o.guestLastName].filter(Boolean).join(" "),
      });
    }
  }

  const movements = await db.cashMovement.findMany({ where: { sessionId }, orderBy: { createdAt: "asc" } });
  const mov = netoMovimientos(movements);
  const expectedCash = openingAmount + totals.EFECTIVO + mov.neto;

  return { orders, orderCount: orders.length, totals, usd, tarjetaPorTipo, transferencias, movements, mov, expectedCash };
}

// Fondo que se dejo en la ultima caja cerrada (para precargar la apertura de la siguiente).
export async function ultimoFondo(): Promise<number | null> {
  const s = await prisma.cashRegisterSession.findFirst({ where: { status: "CLOSED" }, orderBy: { closedAt: "desc" }, select: { closingTotals: true } });
  const f = s?.closingTotals && typeof s.closingTotals === "object" ? Number((s.closingTotals as Record<string, unknown>).fondo) : NaN;
  return Number.isFinite(f) && f >= 0 ? f : null;
}

export { CARD_TYPES, readSplit };
