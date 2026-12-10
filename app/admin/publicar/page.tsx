export const dynamic = "force-dynamic";
import Link from "next/link";
import { prisma } from "@/lib/prisma";

// Para publicar: lo que esta en el local pero todavia no en la web (espera la foto de estudio).
export default async function ParaPublicarPage() {
  const products = await prisma.product.findMany({
    where: { deletedAt: null, isActive: false, isEncargo: false },
    select: {
      id: true, name: true, price: true, colorName: true,
      brand: { select: { name: true } },
      variants: { select: { stock: true } },
      images: { where: { isPrimary: true }, take: 1, select: { url: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div style={{ padding: "28px 24px 48px", maxWidth: "900px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: 700, letterSpacing: "-0.02em" }}>Para publicar</h1>
      <p style={{ fontSize: "13px", color: "#737373", margin: "4px 0 20px" }}>
        {products.length === 0 ? "Todo lo del local ya está en la web ✓" : `${products.length} productos están en el local y esperan la foto de estudio para ir a la web.`}
      </p>

      <div style={{ display: "grid", gap: "10px" }}>
        {products.map((p) => {
          const stock = p.variants.reduce((a, v) => a + v.stock, 0);
          const sinPrecio = !(Number(p.price) > 0);
          return (
            <Link key={p.id} href={"/admin/publicar/" + p.id} style={{ display: "flex", alignItems: "center", gap: "14px", padding: "12px", backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "14px", textDecoration: "none", color: "#0A0A0A" }}>
              {p.images[0]
                ? <img src={p.images[0].url} alt="" style={{ width: "56px", height: "70px", objectFit: "cover", borderRadius: "8px", flexShrink: 0 }} />
                : <div style={{ width: "56px", height: "70px", backgroundColor: "#F4F4F4", borderRadius: "8px", flexShrink: 0 }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: "14px", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</p>
                <p style={{ fontSize: "12px", color: "#737373" }}>{p.brand.name}{p.colorName ? " · " + p.colorName : ""} · {stock} u.</p>
                <p style={{ fontSize: "12px", fontWeight: 600, color: sinPrecio ? "#D97706" : "#0A0A0A", marginTop: "2px" }}>
                  {sinPrecio ? "Sin precio" : "$" + Number(p.price).toLocaleString("es-AR")}
                </p>
              </div>
              <span style={{ fontSize: "12px", fontWeight: 700, padding: "9px 14px", borderRadius: "999px", backgroundColor: "#0A0A0A", color: "white", flexShrink: 0 }}>Publicar →</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
