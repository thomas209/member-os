import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Avisos para la campanita del panel (solo admins: el middleware bloquea a las vendedoras).
// - Una vendedora resto stock de un producto que ya existia.
// - Una caja se cerro con diferencia.
// No hay tabla propia: salen de los movimientos de stock y de los cierres de caja.
// "Leido" se guarda en el navegador (fecha del ultimo vistazo).
export async function GET() {
  const desde = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  const restas = await prisma.stockMovement.findMany({
    where: { createdAt: { gte: desde }, type: "ADJUSTMENT", createdBy: { startsWith: "vendedora:" } },
    select: {
      id: true, createdAt: true, previousStock: true, newStock: true, note: true,
      variant: { select: { size: true, product: { select: { id: true, name: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  const cierres = await prisma.cashRegisterSession.findMany({
    where: { closedAt: { gte: desde }, closingDifference: { not: 0 } },
    select: { id: true, closedAt: true, closingDifference: true, closedByName: true },
    orderBy: { closedAt: "desc" },
    take: 10,
  });

  const items = [
    ...restas
      .filter((m) => m.newStock < m.previousStock)
      .map((m) => {
        const [, quien = "", ...motivo] = (m.note || "").split(" · ");
        return {
          id: "s-" + m.id,
          at: m.createdAt,
          title: (quien.split(" ")[0] || "Una vendedora") + " restó " + (m.previousStock - m.newStock) + " u.",
          detail: m.variant.product.name + " · talle " + m.variant.size + " (" + m.previousStock + " → " + m.newStock + ")" + (motivo.length ? " · " + motivo.join(" · ") : ""),
          href: "/admin/products/" + m.variant.product.id + "/edit",
        };
      }),
    ...cierres.map((c) => {
      const d = Number(c.closingDifference);
      return {
        id: "c-" + c.id,
        at: c.closedAt!,
        title: "Caja cerrada con " + (d > 0 ? "sobrante" : "faltante") + " de $" + Math.abs(d).toLocaleString("es-AR"),
        detail: c.closedByName ? "Cerró " + c.closedByName.split(" ")[0] : "",
        href: "/admin/pos/cash-history/" + c.id,
      };
    }),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at));

  return NextResponse.json({ items });
}
export const dynamic = "force-dynamic";
