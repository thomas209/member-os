import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

// "Celu como lector": el celu escanea y manda el producto a la caja de la compu.
// La cola vive en CashRegisterSession.cartItems (columna que ya existia y no se usaba):
// [{ id, variantId, at, by }]. Solo se guardan los ultimos escaneos de 10 minutos.
type Scan = { id: string; variantId: string; at: number; by: string | null };
const TTL_MS = 10 * 60 * 1000;

function leerCola(raw: unknown): Scan[] {
  return Array.isArray(raw) ? (raw as Scan[]).filter((s) => s && typeof s.variantId === "string" && typeof s.at === "number") : [];
}

// El celu manda un escaneo
export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const { variantId } = await request.json();
    if (!variantId || typeof variantId !== "string") return NextResponse.json({ error: "Código inválido" }, { status: 400 });

    const variant = await prisma.productVariant.findUnique({
      where: { id: variantId },
      select: { size: true, product: { select: { name: true, price: true, deletedAt: true } } },
    });
    if (!variant || variant.product.deletedAt) return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    if (!(Number(variant.product.price) > 0)) return NextResponse.json({ error: variant.product.name + " no tiene precio" }, { status: 400 });

    const ok = await prisma.$transaction(async (tx) => {
      // Candado: dos escaneos al mismo tiempo no se pisan la cola
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727002)`;
      const session = await tx.cashRegisterSession.findFirst({ where: { status: "OPEN" }, orderBy: { openedAt: "desc" }, select: { id: true, cartItems: true } });
      if (!session) return false;
      const ahora = Date.now();
      const cola = leerCola(session.cartItems).filter((s) => ahora - s.at < TTL_MS).slice(-29);
      cola.push({ id: ahora.toString(36) + Math.random().toString(36).slice(2, 7), variantId, at: ahora, by: token.name ? String(token.name) : null });
      await tx.cashRegisterSession.update({ where: { id: session.id }, data: { cartItems: cola } });
      return true;
    });
    if (!ok) return NextResponse.json({ error: "No hay una caja abierta" }, { status: 400 });

    return NextResponse.json({ ok: true, name: variant.product.name, size: variant.size });
  } catch (error) {
    console.error("Error en escaneo remoto:", error);
    return NextResponse.json({ error: "No se pudo enviar a la caja" }, { status: 500 });
  }
}

// La compu pregunta si llegaron escaneos nuevos (despues de `after`, en ms)
export async function GET(request: NextRequest) {
  const after = Number(request.nextUrl.searchParams.get("after")) || 0;
  const session = await prisma.cashRegisterSession.findFirst({ where: { status: "OPEN" }, orderBy: { openedAt: "desc" }, select: { cartItems: true } });
  const scans = session ? leerCola(session.cartItems).filter((s) => s.at > after) : [];
  return NextResponse.json({ scans, now: Date.now() });
}
export const dynamic = "force-dynamic";
