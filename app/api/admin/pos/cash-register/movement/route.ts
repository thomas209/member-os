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
// Anula un movimiento mal cargado de la caja abierta. No se borra: queda en $0 (no suma ni
// resta en ningun total) y con el monto original y quien lo anulo en el motivo.
export async function PATCH(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const { id } = await request.json();
    const mov = await prisma.cashMovement.findUnique({ where: { id: String(id || "") } });
    if (!mov) return NextResponse.json({ error: "No se encontró el movimiento" }, { status: 404 });
    if (Number(mov.amount) === 0) return NextResponse.json({ error: "Ya estaba anulado" }, { status: 400 });

    const note = "ANULADO ($" + Number(mov.amount).toLocaleString("es-AR") + (token.name ? ", por " + String(token.name).split(" ")[0] : "") + ") · " + mov.note;
    // Con guarda: solo si la caja sigue abierta y nadie lo anulo en el medio.
    const r = await prisma.cashMovement.updateMany({ where: { id: mov.id, amount: { gt: 0 }, session: { status: "OPEN" } }, data: { amount: 0, note } });
    if (r.count === 0) return NextResponse.json({ error: "La caja ya está cerrada: no se puede anular" }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error anulando movimiento de caja:", error);
    return NextResponse.json({ error: "No se pudo anular" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
