import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { refrescarTienda } from "@/lib/storeCache";

// Publicar en la web un producto que estaba solo en el local (cuando ya tiene foto de estudio).
// Lo usan Tommy y las vendedoras. body: { images: string[] (la primera es la principal),
// description?: string, price?: number (solo admin), publicar: boolean }.
// Las vendedoras NO pueden cambiar el precio: sin precio no se puede publicar.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const esVendedora = token.role === "VENDEDOR";
    const { id } = await params;
    const body = await request.json();

    const images: string[] = (Array.isArray(body.images) ? body.images : [])
      .map((u: unknown) => String(u || "").trim())
      .filter((u: string) => /^https?:\/\//.test(u))
      .slice(0, 12);
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 4000) : "";
    const publicar = body.publicar === true;
    const nuevoPrecio = !esVendedora && body.price !== undefined && body.price !== null && body.price !== "" ? Number(body.price) : null;
    if (nuevoPrecio !== null && (!Number.isFinite(nuevoPrecio) || nuevoPrecio < 0)) {
      return NextResponse.json({ error: "Precio inválido" }, { status: 400 });
    }

    const product = await prisma.product.findFirst({ where: { id, deletedAt: null }, select: { id: true, price: true, isActive: true } });
    if (!product) return NextResponse.json({ error: "No existe el producto" }, { status: 404 });

    if (images.length === 0) return NextResponse.json({ error: "Tiene que quedar al menos una foto" }, { status: 400 });
    const precioFinal = nuevoPrecio ?? Number(product.price);
    if (publicar && !(precioFinal > 0)) {
      return NextResponse.json({ error: esVendedora ? "No tiene precio: avisale a Tommy para que lo ponga" : "Poné el precio para publicarlo" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      // Fotos: queda exactamente la lista que se ve en pantalla, en ese orden.
      await tx.productImage.deleteMany({ where: { productId: id } });
      await tx.productImage.createMany({ data: images.map((url, i) => ({ productId: id, url, isPrimary: i === 0, sortOrder: i })) });
      await tx.product.update({
        where: { id },
        data: {
          ...(description ? { description } : {}),
          ...(nuevoPrecio !== null ? { price: nuevoPrecio } : {}),
          ...(publicar ? { isActive: true } : {}),
        },
      });
    });

    refrescarTienda();
    return NextResponse.json({ ok: true, publicado: publicar || product.isActive });
  } catch (e) {
    console.error("publicar", e);
    return NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
  }
}
