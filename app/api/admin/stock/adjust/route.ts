import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { refrescarTienda } from "@/lib/storeCache";

// Suma (o resta) stock a un producto que ya existe, desde la carga rapida del local.
// body: { productId, changes: [{ size, delta }] }. Si el talle no existe, se crea.
export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const createdBy = "admin:" + String(token.email || token.id || "backoffice");

    const { productId, changes } = await request.json();
    const cambios = (Array.isArray(changes) ? changes : [])
      .map((c: any) => ({ size: String(c.size || "").trim().toUpperCase(), delta: Math.trunc(Number(c.delta) || 0) }))
      .filter((c) => c.size && c.delta !== 0);
    if (!productId || cambios.length === 0) {
      return NextResponse.json({ error: "No hay cambios de stock" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id: productId, deletedAt: null }, select: { id: true, variants: { select: { id: true, size: true, stock: true } } } });
      if (!product) throw new Error("NO_PRODUCT");
      let sortOrder = product.variants.length;

      for (const c of cambios) {
        const existente = product.variants.find((v) => v.size.toUpperCase() === c.size);
        const previousStock = existente?.stock ?? 0;
        const newStock = Math.max(0, previousStock + c.delta);
        if (newStock === previousStock) continue;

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
            note: "Carga rapida desde el local",
          },
        });
      }
    });

    refrescarTienda();
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    if (error?.message === "NO_PRODUCT") return NextResponse.json({ error: "No se encontro el producto" }, { status: 404 });
    console.error(error);
    return NextResponse.json({ error: "Error al actualizar el stock" }, { status: 500 });
  }
}
