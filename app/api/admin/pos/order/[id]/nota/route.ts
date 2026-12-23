import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

// Nota interna de una venta del local: se puede agregar o corregir despues de cobrar.
// Solo ventas del local: en los pedidos web, notes lo usan los recordatorios automaticos.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const { id } = await params;
    const { nota } = await request.json();
    const notes = String(nota || "").trim().slice(0, 500) || null;
    const r = await prisma.order.updateMany({ where: { id, channel: "POS" }, data: { notes } });
    if (r.count === 0) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
    return NextResponse.json({ notes });
  } catch (error) {
    console.error("Error guardando la nota:", error);
    return NextResponse.json({ error: "No se pudo guardar la nota" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
