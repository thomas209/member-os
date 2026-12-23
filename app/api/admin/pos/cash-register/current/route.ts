import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calcularCaja, ultimoFondo } from "@/lib/cashClose";

// Devuelve la sesion de caja abierta (si hay una) junto con los totales
// vendidos en esa sesion, desglosados por metodo de pago.
export async function GET() {
  try {
    const session = await prisma.cashRegisterSession.findFirst({
      where: { status: "OPEN" },
      orderBy: { openedAt: "desc" },
      include: { openedBy: { select: { firstName: true, lastName: true } } },
    });

    if (!session) {
      // Para precargar "monto inicial" con el fondo que se dejo en el ultimo cierre
      return NextResponse.json({ session: null, ultimoFondo: await ultimoFondo() });
    }

    const c = await calcularCaja(session.id, Number(session.openingAmount));
    const { totals, orderCount, movements, expectedCash } = c;
    const mov = c.mov;

    return NextResponse.json({
      session: {
        id: session.id,
        openingAmount: Number(session.openingAmount),
        openedAt: session.openedAt,
        openedByName: session.openedBy.firstName + " " + session.openedBy.lastName,
      },
      totals,
      usd: c.usd,
      orderCount,
      expectedCash,
      movements: movements.map((m) => ({ id: m.id, type: m.type, amount: Number(m.amount), note: m.note, createdByName: m.createdByName, createdAt: m.createdAt })),
      movementsNet: mov,
      tarjetaPorTipo: c.tarjetaPorTipo,
      transferencias: c.transferencias,
    });
  } catch (error) {
    console.error("Error obteniendo caja:", error);
    return NextResponse.json({ error: "Error al obtener la caja" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
