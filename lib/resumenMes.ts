// Resumen de un mes (hora Argentina): ventas del local y de la web por medio de pago,
// retiros/gastos, diferencias de los cierres y detalle por dia. Lo usan la pantalla
// Caja > Resumen del mes y la descarga para Excel.
// Las ventas cuentan por fecha de creacion, igual que el resumen diario.
import { prisma } from "@/lib/prisma";
import { breakdown, readDolares } from "@/lib/payment-split";
import { COUNTED_ORDER_STATUSES } from "@/lib/customerCrm";
import { netoMovimientos } from "@/lib/cashMovements";
import { diaAR } from "@/lib/diaAR";

const AR = "America/Argentina/Buenos_Aires";
// Argentina es UTC-3 todo el año: el mes arranca a las 03:00 UTC del dia 1.
const inicioMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 1, 3));

// mes: "2026-12". Si falta o no es valido (o es futuro), el mes actual.
export function rangoMes(mes?: string | null, ahora = new Date()) {
  const ar = new Date(ahora.getTime() - 3 * 60 * 60 * 1000);
  let anio = ar.getUTCFullYear(), m = ar.getUTCMonth();
  const x = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(mes || "");
  if (x && inicioMes(Number(x[1]), Number(x[2]) - 1) <= ahora) { anio = Number(x[1]); m = Number(x[2]) - 1; }
  const inicio = inicioMes(anio, m), fin = inicioMes(anio, m + 1);
  const clave = (d: Date) => d.toISOString().slice(0, 7);
  const nombre = (d: Date) => d.toLocaleDateString("es-AR", { month: "long", timeZone: AR });
  const esActual = ahora < fin;
  const anterior = inicioMes(anio, m - 1);
  return {
    inicio, fin, esActual, anio,
    clave: clave(inicio), nombre: nombre(inicio),
    anterior, claveAnterior: clave(anterior), nombreAnterior: nombre(anterior),
    claveSiguiente: esActual ? null : clave(fin),
    // Mes en curso: se compara contra los mismos dias del mes anterior, no contra el mes entero.
    finComparacion: esActual ? new Date(Math.min(anterior.getTime() + (ahora.getTime() - inicio.getTime()), inicio.getTime())) : inicio,
  };
}
export type RangoMes = ReturnType<typeof rangoMes>;

export const ventasDelMes = (r: RangoMes) =>
  prisma.order.findMany({
    where: { createdAt: { gte: r.inicio, lt: r.fin }, status: { in: [...COUNTED_ORDER_STATUSES] } },
    select: {
      orderNumber: true, createdAt: true, channel: true, paymentMethod: true, paymentSplit: true, total: true,
      guestFirstName: true, guestLastName: true,
      items: { select: { productName: true, size: true, quantity: true } },
    },
    orderBy: { createdAt: "asc" },
  });

// Cuanto entro por cada medio. En la web lo que no es transferencia es Mercado Pago.
export function medios(o: { channel: string; paymentMethod: string | null; paymentSplit: unknown; total: unknown }) {
  const total = Number(o.total);
  if (o.channel === "POS") return { ...breakdown(o.paymentMethod, o.paymentSplit, total), MERCADOPAGO: 0 };
  const transf = o.paymentMethod === "TRANSFERENCIA";
  return { EFECTIVO: 0, TARJETA: 0, DOLARES: 0, TRANSFERENCIA: transf ? total : 0, MERCADOPAGO: transf ? 0 : total };
}

export async function resumenMes(r: RangoMes) {
  const [ventas, previo, movimientos, cierres] = await Promise.all([
    ventasDelMes(r),
    prisma.order.aggregate({
      where: { createdAt: { gte: r.anterior, lt: r.finComparacion }, status: { in: [...COUNTED_ORDER_STATUSES] } },
      _sum: { total: true },
    }),
    prisma.cashMovement.findMany({ where: { createdAt: { gte: r.inicio, lt: r.fin } }, select: { type: true, amount: true } }),
    prisma.cashRegisterSession.findMany({ where: { status: "CLOSED", closedAt: { gte: r.inicio, lt: r.fin } }, select: { closingDifference: true } }),
  ]);

  const porMedio = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, DOLARES: 0, MERCADOPAGO: 0 };
  let usd = 0;
  const local = { total: 0, ventas: 0 }, web = { total: 0, ventas: 0 };
  const dias = new Map<string, { dia: string; fecha: Date; local: number; web: number; ventas: number }>();
  for (const o of ventas) {
    const total = Number(o.total), m = medios(o);
    for (const k of Object.keys(porMedio) as (keyof typeof porMedio)[]) porMedio[k] += m[k];
    if (m.DOLARES > 0) usd += readDolares(o.paymentSplit).usd;
    const canal = o.channel === "POS" ? local : web;
    canal.total += total; canal.ventas++;
    const dia = diaAR(o.createdAt);
    const d = dias.get(dia) || { dia, fecha: o.createdAt, local: 0, web: 0, ventas: 0 };
    if (o.channel === "POS") d.local += total; else d.web += total;
    d.ventas++;
    dias.set(dia, d);
  }
  const total = local.total + web.total;
  const anterior = Number(previo._sum.total || 0);
  const difs = cierres.map((c) => Number(c.closingDifference || 0)).filter((d) => Math.abs(d) >= 1);
  return {
    total, ventas: ventas.length, local, web, porMedio, usd,
    promedio: ventas.length ? total / ventas.length : 0,
    anterior, variacion: anterior > 0 ? Math.round(((total - anterior) / anterior) * 100) : null,
    mov: netoMovimientos(movimientos),
    cierres: cierres.length,
    cierresConDiferencia: difs.length,
    sobrantes: difs.filter((d) => d > 0).reduce((a, d) => a + d, 0),
    faltantes: -difs.filter((d) => d < 0).reduce((a, d) => a + d, 0),
    dias: [...dias.values()].reverse(),
  };
}
