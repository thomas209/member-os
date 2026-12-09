import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { refrescarTienda } from "@/lib/storeCache";

// Buscador para la carga rapida: "¿ya esta cargado?" mientras escribis el nombre.
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") || "").trim();
  if (q.length < 3) return NextResponse.json({ products: [] });
  const palabras = q.split(/\s+/).filter(Boolean).slice(0, 4);
  const products = await prisma.product.findMany({
    where: {
      deletedAt: null,
      AND: palabras.map((w) => ({
        OR: [
          { name: { contains: w, mode: "insensitive" as const } },
          { brand: { name: { contains: w, mode: "insensitive" as const } } },
        ],
      })),
    },
    select: {
      id: true, name: true, isActive: true, colorName: true,
      brand: { select: { name: true } },
      category: { select: { name: true } },
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { url: true } },
      variants: { orderBy: { sortOrder: "asc" }, select: { size: true, stock: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 6,
  });
  return NextResponse.json({ products });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, description, brandId, categoryId, gender, price, comparePrice, costPrice, colorName, colorHex, groupSlug, isFeatured, isEncargo, pickupLocation, variants, images } = body;

    // Carga rapida desde el local (/admin/stock/cargar): puede venir sin precio,
    // pero entonces el producto queda oculto de la web hasta completarlo.
    const isActive = body.isActive === false ? false : true;
    if (!name || !brandId || !categoryId || (isActive && !price)) {
      return NextResponse.json({ error: "Faltan campos obligatorios" }, { status: 400 });
    }

    // Sin slug (carga rapida): se arma con el nombre + un sufijo corto para que no choque.
    const slug = body.slug || `${String(name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Math.random().toString(36).slice(2, 6)}`;

    const product = await prisma.product.create({
      data: {
        name,
        slug,
        description,
        brandId,
        categoryId,
        gender: gender || "UNISEX",
        price: price || 0,
        comparePrice: comparePrice || null,
        costPrice: costPrice || null,
        colorName: colorName || null,
        colorHex: colorHex || null,
        groupSlug: groupSlug || null,
        isFeatured: isFeatured || false,
        isEncargo: isEncargo || false,
        pickupLocation: ["PINAMAR", "CABA", "AMBOS"].includes(pickupLocation) ? pickupLocation : "PINAMAR",
        isActive,
        variants: {
          create: variants?.map((v: any, i: number) => ({
            size: v.size,
            stock: v.stock || 0,
            sortOrder: i,
          })) || [],
        },
        images: {
          create: images?.map((img: any) => ({
            url: img.url,
            isPrimary: img.isPrimary || false,
            sortOrder: img.sortOrder || 0,
          })) || [],
        },
      },
    });

    // Registrar StockMovement para cada variante
    for (const variant of variants || []) {
      if (variant.stock > 0) {
        const createdVariant = await prisma.productVariant.findFirst({
          where: { productId: product.id, size: variant.size },
        });
        if (createdVariant) {
          await prisma.stockMovement.create({
            data: {
              variantId: createdVariant.id,
              type: "RESTOCK",
              quantity: variant.stock,
              previousStock: 0,
              newStock: variant.stock,
              createdBy: "admin:backoffice",
              note: "Stock inicial al crear producto",
            },
          });
        }
      }
    }

    refrescarTienda();
    return NextResponse.json({ product: { id: product.id, slug: product.slug } }, { status: 201 });
  } catch (error: any) {
    console.error(error);
    if (error.code === "P2002") {
      return NextResponse.json({ error: "El slug ya existe" }, { status: 400 });
    }
    return NextResponse.json({ error: "Error al crear producto" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
