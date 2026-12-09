import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

// "Celu / iPad como lector": el aparato escanea y manda el producto a la caja de la compu.
// Todo vive en CashRegisterSession.cartItems (columna que ya existia y no se usaba):
// {
//   scans:    [{ id, variantId, action: "add" | "remove", at, by }]  -> eventos para la compu (10 min)
//   receiver: { seenAt, items: [{ name, size, qty, price }], total }  -> lo que la compu tiene en el carrito
// }
type Scan = { id: string; variantId: string; action: "add" | "remove"; at: number; by: string | null };
type Receiver = { seenAt: number; items: { name: string; size: string; qty: number; price: number }[]; total: number };
type Estado = { scans: Scan[]; receiver: Receiver | null };
const TTL_MS = 10 * 60 * 1000;
const ONLINE_MS = 25 * 1000; // la compu avisa cada 10 s; si no aparece en 25 s, no esta escuchando

function leerEstado(raw: unknown): Estado {
  // Compatibilidad: antes era solo un array de escaneos
  const obj = (Array.isArray(raw) ? { scans: raw } : raw && typeof raw === "object" ? raw : {}) as Partial<Estado>;
  const scans = Array.isArray(obj.scans)
    ? obj.scans.filter((s) => s && typeof s.variantId === "string" && typeof s.at === "number").map((s) => ({ ...s, action: s.action === "remove" ? "remove" : "add" }) as Scan)
    : [];
  return { scans, receiver: obj.receiver && typeof obj.receiver.seenAt === "number" ? obj.receiver : null };
}

async function conCaja<T>(fn: (tx: any, session: { id: string; estado: Estado }) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    // Candado: dos escritores al mismo tiempo no se pisan
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(727002)`;
    const s = await tx.cashRegisterSession.findFirst({ where: { status: "OPEN" }, orderBy: { openedAt: "desc" }, select: { id: true, cartItems: true } });
    if (!s) return null;
    return fn(tx, { id: s.id, estado: leerEstado(s.cartItems) });
  });
}

// iPad/celu: manda un escaneo. action "add" (default), "remove" (deshacer) o "swap" (cambiar talle: from -> variantId)
export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const body = await request.json();
    const variantId = typeof body.variantId === "string" ? body.variantId : "";
    const action = body.action === "remove" ? "remove" : body.action === "swap" ? "swap" : "add";
    const from = typeof body.from === "string" ? body.from : "";
    if (!variantId || (action === "swap" && !from)) return NextResponse.json({ error: "Código inválido" }, { status: 400 });

    const variant = await prisma.productVariant.findUnique({
      where: { id: variantId },
      select: {
        id: true, size: true, stock: true,
        product: { select: { name: true, price: true, deletedAt: true, variants: { select: { id: true, size: true, stock: true }, orderBy: { sortOrder: "asc" } } } },
      },
    });
    if (!variant || variant.product.deletedAt) return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    if (action !== "remove" && !(Number(variant.product.price) > 0)) return NextResponse.json({ error: variant.product.name + " no tiene precio" }, { status: 400 });

    const by = token.name ? String(token.name) : null;
    const ok = await conCaja(async (tx, { id, estado }) => {
      const ahora = Date.now();
      const nuevo = (vid: string, a: "add" | "remove", n: number): Scan => ({ id: (ahora + n).toString(36) + Math.random().toString(36).slice(2, 7), variantId: vid, action: a, at: ahora + n, by });
      const eventos = action === "swap" ? [nuevo(from, "remove", 0), nuevo(variantId, "add", 1)] : [nuevo(variantId, action, 0)];
      const scans = [...estado.scans.filter((s) => ahora - s.at < TTL_MS), ...eventos].slice(-40);
      await tx.cashRegisterSession.update({ where: { id }, data: { cartItems: { scans, receiver: estado.receiver } } });
      return true;
    });
    if (!ok) return NextResponse.json({ error: "No hay una caja abierta" }, { status: 400 });

    return NextResponse.json({
      ok: true,
      variantId: variant.id,
      name: variant.product.name,
      size: variant.size,
      stock: variant.stock,
      price: Number(variant.product.price),
      allVariants: variant.product.variants,
    });
  } catch (error) {
    console.error("Error en escaneo remoto:", error);
    return NextResponse.json({ error: "No se pudo enviar a la caja" }, { status: 500 });
  }
}

// GET ?after=ms  -> la compu pide los escaneos nuevos
// GET ?estado=1  -> el iPad pregunta si la compu esta escuchando y que tiene en el carrito
export async function GET(request: NextRequest) {
  const s = await prisma.cashRegisterSession.findFirst({ where: { status: "OPEN" }, orderBy: { openedAt: "desc" }, select: { cartItems: true } });
  const estado = leerEstado(s?.cartItems);
  const ahora = Date.now();
  if (request.nextUrl.searchParams.get("estado")) {
    const r = estado.receiver;
    const online = !!r && ahora - r.seenAt < ONLINE_MS;
    return NextResponse.json({ cajaAbierta: !!s, online, items: online ? r!.items : [], total: online ? r!.total : 0 });
  }
  const after = Number(request.nextUrl.searchParams.get("after")) || 0;
  return NextResponse.json({ scans: estado.scans.filter((x) => x.at > after), now: ahora });
}

// PUT -> la compu avisa "estoy escuchando" y cuenta que tiene en el carrito (cada 10 s y cuando cambia)
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 50).map((i: any) => ({
      name: String(i.name || "").slice(0, 80), size: String(i.size || "").slice(0, 10), qty: Number(i.qty) || 0, price: Number(i.price) || 0,
    }));
    const total = Number(body.total) || 0;
    await conCaja(async (tx, { id, estado }) => {
      await tx.cashRegisterSession.update({ where: { id }, data: { cartItems: { scans: estado.scans, receiver: { seenAt: Date.now(), items, total } } } });
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error en latido de la caja:", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
