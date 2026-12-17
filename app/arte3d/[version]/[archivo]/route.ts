import { prisma } from "@/lib/prisma";
import { aObra, CATEGORIA_ARTE } from "@/lib/arte";
import { armarGlb, armarUsdz, tiene3d, urlTextura } from "@/lib/arte3d";

// /arte3d/<version>/<slug>.glb (Android) y .usdz (iPhone). La version solo sirve
// para que no quede guardado un modelo viejo: lo que se arma sale siempre de la base.
export async function GET(_request: Request, { params }: { params: Promise<{ version: string; archivo: string }> }) {
  const { archivo } = await params;
  const m = archivo.match(/^([a-z0-9-]+)\.(glb|usdz)$/);
  if (!m) return new Response("No encontrado", { status: 404 });

  const producto = await prisma.product.findFirst({
    where: { slug: m[1], isActive: true, deletedAt: null, category: { slug: CATEGORIA_ARTE } },
    include: {
      brand: { select: { name: true } },
      images: { orderBy: { sortOrder: "asc" }, select: { url: true } },
      variants: { orderBy: { sortOrder: "asc" }, select: { id: true, size: true, stock: true } },
    },
  });
  const obra = producto && aObra(producto);
  if (!obra || !tiene3d(obra)) return new Response("No encontrado", { status: 404 });

  const res = await fetch(urlTextura(obra));
  if (!res.ok || !(res.headers.get("content-type") || "").includes("jpeg")) return new Response("No se pudo armar el modelo", { status: 502 });
  const foto = Buffer.from(await res.arrayBuffer());
  const modelo = m[2] === "glb" ? armarGlb(foto, obra.medidas, obra.nombre) : armarUsdz(foto, obra.medidas);

  return new Response(new Uint8Array(modelo), {
    headers: {
      "Content-Type": m[2] === "glb" ? "model/gltf-binary" : "model/vnd.usdz+zip",
      "Content-Length": String(modelo.length),
      "Content-Disposition": `inline; filename="${archivo}"`,
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=604800",
    },
  });
}
