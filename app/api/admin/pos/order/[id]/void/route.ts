import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { refrescarTienda } from "@/lib/storeCache";
import { calcularCaja } from "@/lib/cashClose";
import { breakdown } from "@/lib/payment-split";

// Anula una venta del POS: repone el stock vendido, marca la orden
// como CANCELLED y revierte el uso del cupon si tenia.
// Con la caja abierta puede hacerlo cualquiera que cobre. Con la caja ya cerrada,
// solo un admin y con motivo: se corrige el cierre (el efectivo de esa venta se resta
// de lo esperado Y de lo contado, asi la diferencia no cambia) y queda anotado.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { id } = await params;

    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: true, cashRegisterSession: true },
    });

    if (!order) {
      return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
    }
    if (order.channel !== "POS") {
      return NextResponse.json({ error: "Esta accion es solo para ventas del local" }, { status: 400 });
    }
    if (order.status === "CANCELLED") {
      return NextResponse.json({ error: "Esta venta ya estaba anulada" }, { status: 400 });
    }
    if (!order.cashRegisterSession || !order.cashRegisterSessionId) {
      return NextResponse.json({ error: "Esta venta no tiene una caja asociada" }, { status: 400 });
    }
    const sessionId = order.cashRegisterSessionId;
    const esAdmin = token.role === "SUPER_ADMIN" || token.role === "ADMIN";
    const body = await request.json().catch(() => ({}));
    const motivo = String(body?.motivo || "").trim().slice(0, 200);
    if (order.cashRegisterSession.status !== "OPEN") {
      if (!esAdmin) return NextResponse.json({ error: "La caja ya está cerrada: solo un administrador puede anular esta venta" }, { status: 403 });
      if (!motivo) return NextResponse.json({ error: "Escribí el motivo de la anulación" }, { status: 400 });
    }

    const createdBy = "pos:" + String(token.email || token.id);

    let yaAnulada = false;
    let cajaSeCerro = false;
    await prisma.$transaction(async (tx) => {
      // Bloquea la caja mientras se anula: dos anulaciones juntas no se pisan el cierre.
      await tx.$queryRaw`SELECT id FROM "CashRegisterSession" WHERE id = ${sessionId} FOR UPDATE`;
      const caja = await tx.cashRegisterSession.findUniqueOrThrow({ where: { id: sessionId } });
      // Se cerro justo mientras se anulaba: que lo repita viendo el aviso de caja cerrada.
      if (caja.status !== "OPEN" && order.cashRegisterSession!.status === "OPEN") { cajaSeCerro = true; return; }

      // Reclamo atomico: con doble toque, solo una anulacion devuelve el stock.
      const claim = await tx.order.updateMany({ where: { id: order.id, status: { not: "CANCELLED" } }, data: { status: "CANCELLED" } });
      if (claim.count === 0) { yaAnulada = true; return; }

      for (const item of order.items) {
        const variant = await tx.productVariant.findUnique({ where: { id: item.variantId } });
        if (!variant) continue;

        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { increment: item.quantity } },
        });

        await tx.stockMovement.create({
          data: {
            variantId: item.variantId,
            type: "CANCELLED",
            quantity: item.quantity,
            previousStock: variant.stock,
            newStock: variant.stock + item.quantity,
            orderId: order.id,
            createdBy,
            note: "Anulacion de venta #" + order.orderNumber + (motivo ? " · " + motivo : ""),
          },
        });
      }

      if (order.couponId) {
        await tx.coupon.update({
          where: { id: order.couponId },
          data: { usedCount: { decrement: 1 } },
        });
      }

      if (caja.status !== "OPEN") {
        const monto = Number(order.total);
        const efectivo = breakdown(order.paymentMethod, order.paymentSplit, monto).EFECTIVO;
        const c = await calcularCaja(caja.id, Number(caja.openingAmount), tx); // ya sin esta venta
        const contado = caja.closingAmountCounted !== null ? Number(caja.closingAmountCounted) - efectivo : null;
        const viejo = (caja.closingTotals && typeof caja.closingTotals === "object" ? caja.closingTotals : {}) as Record<string, any>;
        const fondo = typeof viejo.fondo === "number" && contado !== null ? Math.max(0, Math.min(viejo.fondo, contado)) : null;
        await tx.cashRegisterSession.update({
          where: { id: caja.id },
          data: {
            closingAmountCounted: contado,
            expectedCash: caja.expectedCash !== null ? Number(caja.expectedCash) - efectivo : null,
            closingTotals: {
              ...viejo, ...c.totals, usd: c.usd, orderCount: c.orderCount, tarjetaPorTipo: c.tarjetaPorTipo,
              transferenciasPendientes: (Array.isArray(viejo.transferenciasPendientes) ? viejo.transferenciasPendientes : []).filter((t: any) => t.orderNumber !== order.orderNumber),
              ...(fondo !== null && contado !== null ? { fondo, aRetirar: Math.round((contado - fondo) * 100) / 100 } : {}),
              anulaciones: [
                ...(Array.isArray(viejo.anulaciones) ? viejo.anulaciones : []),
                { orderNumber: order.orderNumber, monto, efectivo, motivo, por: String(token.name || token.email || ""), fecha: new Date().toISOString() },
              ],
            },
          },
        });
      }
    });

    if (cajaSeCerro) {
      return NextResponse.json({ error: "La caja se acaba de cerrar. Recargá la página y probá de nuevo." }, { status: 409 });
    }

    if (yaAnulada) {
      return NextResponse.json({ error: "Esta venta ya estaba anulada" }, { status: 400 });
    }
    refrescarTienda();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error anulando venta:", error);
    return NextResponse.json({ error: "Error al anular la venta" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
