import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const variant = await prisma.productVariant.findUnique({
      where: { id },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            price: true,
            colorName: true,
            colorHex: true,
            isActive: true,
            deletedAt: true,
            brand: { select: { name: true } },
            // La principal si hay; si no, la primera (los productos viejos no tienen ninguna marcada como principal)
            images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { url: true } },
            variants: {
              select: { id: true, size: true, stock: true },
              orderBy: { sortOrder: "asc" },
            },
          },
        },
      },
    });

    // Los ocultos de la web ("solo local") se venden igual en el local; los archivados no.
    if (!variant || variant.product.deletedAt) {
      return NextResponse.json({ error: "Producto no encontrado o archivado" }, { status: 404 });
    }
    if (!(Number(variant.product.price) > 0)) {
      return NextResponse.json({ error: variant.product.name + " no tiene precio. Ponéselo en Productos antes de venderlo." }, { status: 400 });
    }

    return NextResponse.json({
      variantId: variant.id,
      productId: variant.product.id,
      name: variant.product.name,
      brand: variant.product.brand.name,
      size: variant.size,
      colorName: variant.product.colorName,
      colorHex: variant.product.colorHex,
      price: Number(variant.product.price),
      stock: variant.stock,
      image: variant.product.images[0]?.url ?? null,
      allVariants: variant.product.variants,
    });
  } catch (error) {
    console.error("Error buscando variante:", error);
    return NextResponse.json({ error: "Error al buscar el producto" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
