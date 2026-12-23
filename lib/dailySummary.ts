// Resumen del dia (hora Argentina): ventas del local y de la web, medios de pago,
// cajas cerradas (diferencia y quien cerro), retiros/gastos, top productos y
// talles que se quedaron sin stock. Lo usa el cron nocturno (mail a los admins).
import { prisma } from "@/lib/prisma";
import { breakdown } from "@/lib/payment-split";
import { COUNTED_ORDER_STATUSES } from "@/lib/customerCrm";
import { netoMovimientos } from "@/lib/cashMovements";

// Argentina es UTC-3 todo el año (sin horario de verano).
const AR_OFFSET_MS = 3 * 60 * 60 * 1000;

// Dia argentino que contiene a `ref` (por defecto: el que acaba de terminar si son las 00-03 hs AR).
export function rangoDiaAR(ref: Date) {
  const ar = new Date(ref.getTime() - AR_OFFSET_MS);
  const inicio = new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate()) + AR_OFFSET_MS);
  const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000);
  const etiqueta = inicio.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" });
  return { inicio, fin, etiqueta };
}

export type DailySummary = Awaited<ReturnType<typeof buildDailySummary>>;

export async function buildDailySummary(inicio: Date, fin: Date) {
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: inicio, lt: fin }, status: { in: [...COUNTED_ORDER_STATUSES] } },
    select: {
      channel: true, paymentMethod: true, paymentSplit: true, total: true, sellerName: true,
      items: { select: { productName: true, size: true, quantity: true, variantId: true } },
    },
  });
  // Pedidos web pagados hoy aunque se hayan creado antes cuentan por la fecha de creacion:
  // es simple y coincide con la lista de Pedidos.

  const local = { total: 0, ventas: 0, EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, DOLARES: 0 };
  const web = { total: 0, ventas: 0, MERCADOPAGO: 0, TRANSFERENCIA: 0 };
  const porVendedora: Record<string, { ventas: number; total: number }> = {};
  const productos: Record<string, { nombre: string; unidades: number }> = {};
  const variantesVendidas = new Set<string>();

  for (const o of orders) {
    const total = Number(o.total);
    if (o.channel === "POS") {
      local.total += total; local.ventas++;
      const b = breakdown(o.paymentMethod, o.paymentSplit, total);
      local.EFECTIVO += b.EFECTIVO; local.TARJETA += b.TARJETA; local.TRANSFERENCIA += b.TRANSFERENCIA; local.DOLARES += b.DOLARES;
      const v = o.sellerName || "Sin nombre";
      porVendedora[v] = porVendedora[v] || { ventas: 0, total: 0 };
      porVendedora[v].ventas++; porVendedora[v].total += total;
    } else {
      web.total += total; web.ventas++;
      if (o.paymentMethod === "TRANSFERENCIA") web.TRANSFERENCIA += total; else web.MERCADOPAGO += total;
    }
    for (const it of o.items) {
      productos[it.productName] = productos[it.productName] || { nombre: it.productName, unidades: 0 };
      productos[it.productName].unidades += it.quantity;
      variantesVendidas.add(it.variantId);
    }
  }

  const topProductos = Object.values(productos).sort((a, b) => b.unidades - a.unidades).slice(0, 5);

  // Talles que se vendieron hoy y quedaron en 0
  const agotados = variantesVendidas.size
    ? await prisma.productVariant.findMany({
        where: { id: { in: [...variantesVendidas] }, stock: 0 },
        select: { size: true, product: { select: { name: true } } },
        take: 15,
      })
    : [];

  // Cajas cerradas en el dia
  const sesiones = await prisma.cashRegisterSession.findMany({
    where: { closedAt: { gte: inicio, lt: fin } },
    include: { cashMovements: true },
    orderBy: { closedAt: "asc" },
  });
  const cajas = sesiones.map((s) => {
    const ct = (s.closingTotals && typeof s.closingTotals === "object" ? s.closingTotals : {}) as Record<string, any>;
    const tpt = (ct.tarjetaPorTipo || {}) as Record<string, number>;
    const posnet = (ct.posnet || {}) as Record<string, number>;
    const posnetDif = Object.keys(posnet).filter((k) => Math.abs(Number(posnet[k]) - Number(tpt[k] || 0)) >= 1)
      .map((k) => ({ tipo: k, sistema: Number(tpt[k] || 0), posnet: Number(posnet[k]) }));
    return ({
    esperado: s.expectedCash !== null ? Number(s.expectedCash) : null,
    contado: s.closingAmountCounted !== null ? Number(s.closingAmountCounted) : null,
    diferencia: s.closingDifference !== null ? Number(s.closingDifference) : null,
    cerroPor: s.closedByName,
    movimientos: s.cashMovements.map((m) => ({ tipo: m.type, monto: Number(m.amount), motivo: m.note, por: m.createdByName })),
    neto: netoMovimientos(s.cashMovements),
    motivo: typeof ct.motivo === "string" ? ct.motivo : null,
    aRetirar: typeof ct.aRetirar === "number" ? ct.aRetirar : null,
    fondo: typeof ct.fondo === "number" ? ct.fondo : null,
    posnetDif,
    transferenciasPendientes: Array.isArray(ct.transferenciasPendientes) ? (ct.transferenciasPendientes as { orderNumber: number; monto: number }[]) : [],
  });
  });

  // Stock restado a mano en el dia (carga rapida), con quien y por que
  const restasMovs = await prisma.stockMovement.findMany({
    where: { createdAt: { gte: inicio, lt: fin }, type: "ADJUSTMENT", note: { startsWith: "Carga rapida" } },
    select: { previousStock: true, newStock: true, note: true, variant: { select: { size: true, product: { select: { name: true } } } } },
    orderBy: { createdAt: "asc" },
    take: 30,
  });
  const restas = restasMovs
    .filter((m) => m.newStock < m.previousStock)
    .map((m) => ({
      detalle: m.variant.product.name + " · talle " + m.variant.size + " (" + m.previousStock + " → " + m.newStock + ")",
      // note: "Carga rapida desde el local · Nombre · motivo"
      quienMotivo: (m.note || "").split(" · ").slice(1).join(" · "),
    }));

  // Caja que quedo abierta (se olvidaron de cerrar)
  const abierta = await prisma.cashRegisterSession.findFirst({ where: { status: "OPEN" }, select: { openedAt: true } });

  return {
    local, web, total: local.total + web.total, ventas: local.ventas + web.ventas,
    porVendedora: Object.entries(porVendedora).map(([nombre, v]) => ({ nombre, ...v })).sort((a, b) => b.total - a.total),
    topProductos,
    agotados: agotados.map((a) => a.product.name + " · talle " + a.size),
    cajas,
    restas,
    cajaAbierta: !!abierta,
  };
}
