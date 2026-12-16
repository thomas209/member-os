import { prisma } from "@/lib/prisma";
import { unstable_cache } from "next/cache";
import { TAG_TIENDA } from "@/lib/storeCache";
import { aObra, sinRepetidas, CATEGORIA_ARTE } from "@/lib/arte";

// Todas las obras publicadas. Primero las destacadas y despues por precio.
// Se guarda 1 minuto y se refresca sola al guardar un producto en el admin.
export const getObras = unstable_cache(
  async () => {
    const rows = await prisma.product.findMany({
      where: { isActive: true, deletedAt: null, category: { slug: CATEGORIA_ARTE } },
      include: {
        brand: { select: { name: true } },
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], select: { url: true } },
        variants: { orderBy: { sortOrder: "asc" }, select: { id: true, size: true, stock: true } },
      },
      orderBy: [{ isFeatured: "desc" }, { price: "desc" }, { createdAt: "desc" }],
    });
    return sinRepetidas(rows.map(aObra));
  },
  ["arte-v1"],
  { revalidate: 60, tags: [TAG_TIENDA] }
);
