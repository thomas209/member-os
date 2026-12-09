import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { CASH_MOVEMENT_TYPES } from "@/lib/cashMovements";

// Registra un retiro, gasto o ingreso de efectivo en la caja abierta.
export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

    const body = await request.json();
    const type = String(body.type || "");
    const amount = Math.round(Number(body.amount) * 100) / 100;
    const note = String(body.note || "").trim().slice(0, 200);

    if (!(CASH_MOVEMENT_TYPES as readonly string[]).includes(type)) return NextResponse.json({ error: "Tipo inválido" }, { status: 400 });
    if (!(amount > 0)) return NextResponse.json({ error: "Poné el monto" }, { status: 400 });
    if (!note) return NextResponse.json({ error: "Poné el motivo (ej: pago a proveedor, retiro de Tommy)" }, { status: 400 });

    const session = await prisma.cashRegisterSession.findFirst({ where: { status: "OPEN" }, orderBy: { openedAt: "desc" } });
    if (!session) return NextResponse.json({ error: "No hay una caja abierta" }, { status: 400 });

    const mov = await prisma.cashMovement.create({
      data: { sessionId: session.id, type, amount, note, createdByName: token.name ? String(token.name) : null },
    });
    return NextResponse.json({ movement: { id: mov.id } }, { status: 201 });
  } catch (error) {
    console.error("Error registrando movimiento de caja:", error);
    return NextResponse.json({ error: "No se pudo registrar" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
