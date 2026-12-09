import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { refrescarTienda } from "@/lib/storeCache";
import { sendStockAlertEmail } from "@/lib/email";

// Suma (o resta) stock a un producto que ya existe, desde la carga rapida del local.
// body: { productId, changes: [{ size, delta }] }. Si el talle no existe, se crea.
export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    // "vendedora:" marca los movimientos de las vendedoras (de ahi salen los avisos del panel).
    const createdBy = (token.role === "VENDEDOR" ? "vendedora:" : "admin:") + String(token.email || token.id || "backoffice");

    const { productId, changes, motivo: motivoRaw } = await request.json();
    const motivo = String(motivoRaw || "").trim().slice(0, 200);
    const esVendedora = token.role === "VENDEDOR";
    const quien = String(token.name || token.email || "Alguien");
    const cambios = (Array.isArray(changes) ? changes : [])
      .map((c: any) => ({ size: String(c.size || "").trim().toUpperCase(), delta: Math.trunc(Number(c.delta) || 0) }))
      .filter((c) => c.size && c.delta !== 0);
    if (!productId || cambios.length === 0) {
      return NextResponse.json({ error: "No hay cambios de stock" }, { status: 400 });
    }
    // Restar stock pide motivo (ej: "estaba mal contado", "fallado", "se lo llevó Tommy")
    if (cambios.some((c) => c.delta < 0) && !motivo) {
      return NextResponse.json({ error: "Para restar stock poné el motivo" }, { status: 400 });
    }
    const restas: { talle: string; antes: number; despues: number }[] = [];
    let nombreProducto = "";

    await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id: productId, deletedAt: null }, select: { id: true, name: true, variants: { select: { id: true, size: true, stock: true } } } });
      if (!product) throw new Error("NO_PRODUCT");
      nombreProducto = product.name;
      let sortOrder = product.variants.length;

      for (const c of cambios) {
        const existente = product.variants.find((v) => v.size.toUpperCase() === c.size);
        const previousStock = existente?.stock ?? 0;
        const newStock = Math.max(0, previousStock + c.delta);
        if (newStock === previousStock) continue;
        if (newStock < previousStock) restas.push({ talle: c.size, antes: previousStock, despues: newStock });

        const variantId = existente
          ? (await tx.productVariant.update({ where: { id: existente.id }, data: { stock: newStock } })).id
          : (await tx.productVariant.create({ data: { productId, size: c.size, stock: newStock, sortOrder: sortOrder++ } })).id;

        await tx.stockMovement.create({
          data: {
            variantId,
            type: newStock > previousStock ? "RESTOCK" : "ADJUSTMENT",
            quantity: Math.abs(newStock - previousStock),
            previousStock,
            newStock,
            createdBy,
            note: "Carga rapida desde el local · " + quien + (motivo ? " · " + motivo : ""),
          },
        });
      }
    });

    // Una vendedora resto stock de algo que ya estaba cargado: aviso al instante a los admins.
    if (esVendedora && restas.length > 0) {
      try {
        const admins = await prisma.adminUser.findMany({ where: { isActive: true, role: { in: ["SUPER_ADMIN", "ADMIN", "OPERATOR"] } }, select: { email: true } });
        const to = process.env.DAILY_SUMMARY_TO ? process.env.DAILY_SUMMARY_TO.split(",").map((e) => e.trim()) : admins.map((a) => a.email);
        if (to.length) {
          const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";
          await sendStockAlertEmail({
            to, quien: quien.split(" ")[0], producto: nombreProducto, cambios: restas, motivo,
            cuando: new Date().toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" }),
            url: baseUrl + "/admin/products/" + productId + "/edit",
          });
        }
      } catch (e) {
        console.error("No se pudo mandar el aviso de stock:", e);
      }
    }

    refrescarTienda();
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    if (error?.message === "NO_PRODUCT") return NextResponse.json({ error: "No se encontro el producto" }, { status: 404 });
    console.error(error);
    return NextResponse.json({ error: "Error al actualizar el stock" }, { status: 500 });
  }
}
