import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { breakdown } from "@/lib/payment-split";
import { netoMovimientos } from "@/lib/cashMovements";

// Cierra la sesion de caja abierta: compara el efectivo contado a mano
// contra lo esperado (apertura + ventas en efectivo de la sesion).
export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const body = await request.json();
    const { sessionId } = body;
    const counted = Number(body.closingAmountCounted);

    if (!sessionId || isNaN(counted) || counted < 0) {
      return NextResponse.json({ error: "Faltan datos para cerrar la caja" }, { status: 400 });
    }

    const session = await prisma.cashRegisterSession.findUnique({ where: { id: sessionId } });
    if (!session || session.status !== "OPEN") {
      return NextResponse.json({ error: "No se encontro una caja abierta con ese id" }, { status: 400 });
    }

    // Solo la parte en efectivo de cada venta (incluye la parte en efectivo
    // de los pagos divididos).
    const orders = await prisma.order.findMany({
      where: { cashRegisterSessionId: session.id, status: { not: "CANCELLED" } },
      select: { paymentMethod: true, paymentSplit: true, total: true },
    });

    const totals = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0 };
    for (const o of orders) {
      const b = breakdown(o.paymentMethod, o.paymentSplit, Number(o.total));
      totals.EFECTIVO += b.EFECTIVO;
      totals.TARJETA += b.TARJETA;
      totals.TRANSFERENCIA += b.TRANSFERENCIA;
    }

    const movements = await prisma.cashMovement.findMany({ where: { sessionId: session.id } });
    const mov = netoMovimientos(movements);
    const expectedCash = Number(session.openingAmount) + totals.EFECTIVO + mov.neto;
    const difference = counted - expectedCash;

    const admin = await prisma.adminUser.findUnique({ where: { id: token.id as string }, select: { firstName: true, lastName: true } }).catch(() => null);
    const closedByName = admin ? (admin.firstName + " " + admin.lastName).trim() : String(token.email || token.name || "");

    // Se guarda la foto del cierre (esperado, diferencia, totales y quien cerro),
    // asi el historial muestra exactamente lo que se cerro. updateMany con
    // status OPEN: si se toca dos veces "Cerrar caja", el segundo no pisa nada.
    const closed = await prisma.cashRegisterSession.updateMany({
      where: { id: session.id, status: "OPEN" },
      data: {
        status: "CLOSED",
        closedAt: new Date(),
        closingAmountCounted: counted,
        expectedCash,
        closingDifference: difference,
        closingTotals: { ...totals, orderCount: orders.length, retiros: mov.retiros, gastos: mov.gastos, ingresos: mov.ingresos },
        closedByName: closedByName || null,
      },
    });
    if (closed.count === 0) {
      return NextResponse.json({ error: "Esta caja ya estaba cerrada" }, { status: 400 });
    }

    return NextResponse.json({
      session: { id: session.id },
      expectedCash,
      counted,
      difference,
    });
  } catch (error) {
    console.error("Error cerrando caja:", error);
    return NextResponse.json({ error: "Error al cerrar la caja" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
