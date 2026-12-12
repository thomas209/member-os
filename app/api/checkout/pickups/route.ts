import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pickupsFor, PICKUP_POINTS } from "@/lib/pickup";

// El checkout pregunta aca que retiros mostrar. Se calcula con los datos
// reales del producto (no con lo que guarda el carrito en el navegador).
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const ids: string[] = Array.isArray(body.variantIds) ? body.variantIds.filter((x: unknown) => typeof x === "string").slice(0, 50) : [];
    if (ids.length === 0) return NextResponse.json({ pickups: [] });
    const variants = await prisma.productVariant.findMany({
      where: { id: { in: ids } },
      select: { product: { select: { pickupLocation: true } } },
    });
    if (variants.length !== new Set(ids).size) return NextResponse.json({ pickups: [] });
    const pickups = pickupsFor(variants.map((v) => v.product.pickupLocation)).map((id) => ({ id, ...PICKUP_POINTS[id] }));
    return NextResponse.json({ pickups });
  } catch {
    return NextResponse.json({ pickups: [] });
  }
}
