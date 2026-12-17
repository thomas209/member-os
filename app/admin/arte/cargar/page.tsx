import { prisma } from "@/lib/prisma";
import { CATEGORIA_ARTE, aObra, esMarcaDeCuadros, urlFoto } from "@/lib/arte";
import CargarObra, { type ObraCargada } from "./CargarObra";

export const dynamic = "force-dynamic";

export default async function CargarObraPage() {
  const [categoria, marcas] = await Promise.all([
    prisma.category.findUnique({ where: { slug: CATEGORIA_ARTE }, select: { id: true } }),
    prisma.brand.findMany({ select: { id: true, name: true } }),
  ]);
  const marca = marcas.find((m) => esMarcaDeCuadros(m.name));
  if (!categoria || !marca) {
    return <p style={{ padding: "32px 16px" }}>Para cargar cuadros hace falta la categoría &quot;Arte&quot; y la marca &quot;Member Club&quot;. Crealas en Categorías y Marcas.</p>;
  }

  const rows = await prisma.product.findMany({
    where: { categoryId: categoria.id, brandId: marca.id, deletedAt: null },
    include: {
      brand: { select: { name: true } },
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], select: { url: true } },
      variants: { orderBy: { sortOrder: "asc" }, select: { id: true, size: true, stock: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  const obras: ObraCargada[] = rows.map((r) => {
    const o = aObra(r);
    return {
      id: o.id, slug: o.slug, nombre: o.nombre, precio: o.precio, activa: r.isActive, datos: o.datos, texto: o.texto,
      stock: r.variants.reduce((a, v) => a + v.stock, 0),
      // Para pasar a "pieza unica" el stock se corrige en el talle que ya tiene
      talles: r.variants.map((v) => v.size),
      miniatura: o.foto ? urlFoto(o.foto, 400) : null,
    };
  });
  return <CargarObra categoryId={categoria.id} brandId={marca.id} obras={obras} />;
}
