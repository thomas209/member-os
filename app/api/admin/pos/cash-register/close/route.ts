import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { calcularCaja, CARD_TYPES } from "@/lib/cashClose";
import { BILLETES } from "@/lib/billetes";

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

    const c = await calcularCaja(session.id, Number(session.openingAmount));
    const { totals, mov, expectedCash } = c;
    const difference = Math.round((counted - expectedCash) * 100) / 100;

    // Motivo obligatorio si el efectivo no cuadra
    const motivo = String(body.motivo || "").trim().slice(0, 300);
    if (Math.abs(difference) >= 1 && !motivo) {
      return NextResponse.json({ error: "El efectivo no cuadra: escribí el motivo de la diferencia" }, { status: 400 });
    }

    // Cierre del posnet (opcional): lo que dice el lote por tipo de tarjeta
    const posnetRaw = body.posnet && typeof body.posnet === "object" ? body.posnet : {};
    const posnet: Record<string, number> = {};
    for (const t of CARD_TYPES) {
      const v = Number(posnetRaw[t]);
      if (posnetRaw[t] !== "" && posnetRaw[t] !== null && posnetRaw[t] !== undefined && Number.isFinite(v) && v >= 0) posnet[t] = v;
    }

    // Detalle del contador de billetes (opcional). Solo se guarda si suma lo contado.
    const billetesRaw = body.billetes && typeof body.billetes === "object" ? body.billetes : {};
    const billetes: Record<string, number> = {};
    for (const k of [...BILLETES.map(String), "otros"]) {
      const v = Number(billetesRaw[k]);
      if (Number.isInteger(v) && v > 0) billetes[k] = v;
    }
    const sumaBilletes = Object.entries(billetes).reduce((a, [k, v]) => a + (k === "otros" ? v : Number(k) * v), 0);
    const guardarBilletes = sumaBilletes > 0 && sumaBilletes === counted;

    // Transferencias tildadas contra el banco / Mercado Pago
    const tildadas = new Set<string>(Array.isArray(body.transferenciasOk) ? body.transferenciasOk.map(String) : []);
    const transferenciasPendientes = c.transferencias.filter((t) => !tildadas.has(t.id)).map((t) => ({ orderNumber: t.orderNumber, monto: t.monto }));

    // Fondo que queda para mañana; el resto se retira
    const fondoNum = Number(body.fondo);
    const fondo = Number.isFinite(fondoNum) && fondoNum >= 0 ? Math.min(fondoNum, counted) : null;
    const aRetirar = fondo !== null ? Math.round((counted - fondo) * 100) / 100 : null;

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
        closingTotals: {
          ...totals, usd: c.usd, orderCount: c.orderCount, retiros: mov.retiros, gastos: mov.gastos, ingresos: mov.ingresos,
          tarjetaPorTipo: c.tarjetaPorTipo,
          ...(Object.keys(posnet).length ? { posnet } : {}),
          transferenciasPendientes,
          ...(fondo !== null ? { fondo, aRetirar } : {}),
          ...(motivo ? { motivo } : {}),
          ...(guardarBilletes ? { billetes } : {}),
        },
        closedByName: closedByName || null,
      },
    });
    if (closed.count === 0) {
      return NextResponse.json({ error: "Esta caja ya estaba cerrada" }, { status: 400 });
    }

    return NextResponse.json({
      session: { id: session.id },
      ...(token.role !== "VENDEDOR" ? { excelId: session.id } : {}),
      openingAmount: Number(session.openingAmount),
      expectedCash,
      counted,
      difference,
      totals,
      usd: c.usd,
      tarjetaPorTipo: c.tarjetaPorTipo,
      posnet,
      transferenciasPendientes,
      fondo,
      aRetirar,
      motivo,
      ...(guardarBilletes ? { billetes } : {}),
      mov,
      orderCount: c.orderCount,
      closedByName,
      closedAt: new Date(),
    });
  } catch (error) {
    console.error("Error cerrando caja:", error);
    return NextResponse.json({ error: "Error al cerrar la caja" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
