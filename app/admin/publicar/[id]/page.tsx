export const dynamic = "force-dynamic";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import PublicarForm from "./PublicarForm";

export default async function PublicarProductoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await prisma.product.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true, name: true, description: true, price: true, isActive: true, colorName: true,
      brand: { select: { name: true } },
      variants: { select: { size: true, stock: true }, orderBy: { sortOrder: "asc" } },
      images: { select: { url: true }, orderBy: { sortOrder: "asc" } },
    },
  });
  if (!p) notFound();
  return (
    <PublicarForm
      product={{
        id: p.id, name: p.name, description: p.description || "", price: Number(p.price), isActive: p.isActive,
        detalle: [p.brand.name, p.colorName].filter(Boolean).join(" · "),
        talles: p.variants.filter((v) => v.stock > 0).map((v) => `${v.size} (${v.stock})`).join(" · "),
        images: p.images.map((i) => i.url),
      }}
    />
  );
}
