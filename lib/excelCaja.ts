// Excel de los cierres de caja: uno solo o todos los de un rango de dias (ej. una semana).
// Hojas: Resumen (una columna por cierre + total), Ventas y Movimientos de efectivo.
import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { breakdown, paymentLabel, readCardType, readDolares } from "@/lib/payment-split";
import { netoMovimientos, CASH_MOVEMENT_LABELS } from "@/lib/cashMovements";

const AR = "America/Argentina/Buenos_Aires";
const TRES_HORAS = 3 * 60 * 60 * 1000;
const UN_DIA = 24 * 60 * 60 * 1000;
const FECHA = /^20\d{2}-\d{2}-\d{2}$/;

// Excel no tiene zona horaria: se guarda la hora de Argentina (UTC-3 todo el año).
const horaAR = (d: Date) => new Date(d.getTime() - TRES_HORAS);
export const claveDia = (d: Date) => horaAR(d).toISOString().slice(0, 10);

// "2026-12-14" y "2026-12-20" (los dos incluidos) -> desde/hasta en hora Argentina.
export function rangoDias(desde: string | null, hasta: string | null) {
  if (!desde || !hasta || !FECHA.test(desde) || !FECHA.test(hasta)) return null;
  const [a, b] = desde <= hasta ? [desde, hasta] : [hasta, desde];
  const inicio = new Date(a + "T03:00:00Z"), fin = new Date(new Date(b + "T03:00:00Z").getTime() + UN_DIA);
  if (isNaN(inicio.getTime()) || isNaN(fin.getTime())) return null;
  return { desde: a, hasta: b, inicio, fin };
}

export const cierresParaExcel = (where: Prisma.CashRegisterSessionWhereInput) =>
  prisma.cashRegisterSession.findMany({
    where: { ...where, status: "CLOSED", closedAt: { not: null, ...(where.closedAt as object | undefined) } },
    orderBy: { closedAt: "asc" },
    include: {
      cashMovements: { orderBy: { createdAt: "asc" } },
      orders: {
        orderBy: { createdAt: "asc" },
        select: {
          orderNumber: true, createdAt: true, status: true, total: true, paymentMethod: true, paymentSplit: true, notes: true,
          guestFirstName: true, guestLastName: true,
          items: { select: { productName: true, size: true, quantity: true } },
        },
      },
    },
  });
type Cierre = Awaited<ReturnType<typeof cierresParaExcel>>[number];

// Mismo criterio que el detalle del cierre: vale la foto guardada al cerrar;
// las cajas viejas, sin foto, se recalculan.
function numeros(c: Cierre) {
  const validas = c.orders.filter((o) => o.status !== "CANCELLED");
  const t = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, DOLARES: 0 };
  let usd = 0;
  const tipos: Record<string, number> = { DEBITO: 0, CREDITO_1: 0, CREDITO_3: 0, SIN_TIPO: 0 };
  for (const o of validas) {
    const b = breakdown(o.paymentMethod, o.paymentSplit, Number(o.total));
    t.EFECTIVO += b.EFECTIVO; t.TARJETA += b.TARJETA; t.TRANSFERENCIA += b.TRANSFERENCIA; t.DOLARES += b.DOLARES;
    if (b.DOLARES > 0) usd += readDolares(o.paymentSplit).usd;
    tipos[readCardType(o.paymentSplit) ?? "SIN_TIPO"] += b.TARJETA;
  }
  const foto = (c.closingTotals && typeof c.closingTotals === "object" ? c.closingTotals : null) as (Record<string, unknown> & { tarjetaPorTipo?: Record<string, number> }) | null;
  if (foto) {
    for (const k of ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "DOLARES"] as const) t[k] = Number(foto[k]) || 0;
    usd = Number(foto.usd) || 0;
  }
  const porTipo: Record<string, number> = foto?.tarjetaPorTipo ?? tipos;
  const mov = netoMovimientos(c.cashMovements);
  const inicial = Number(c.openingAmount);
  const esperado = c.expectedCash !== null ? Number(c.expectedCash) : inicial + t.EFECTIVO + mov.neto;
  const contado = c.closingAmountCounted !== null ? Number(c.closingAmountCounted) : null;
  return {
    ventas: validas.length, ...t, usd, total: t.EFECTIVO + t.TARJETA + t.TRANSFERENCIA + t.DOLARES,
    debito: Number(porTipo.DEBITO) || 0, credito1: Number(porTipo.CREDITO_1) || 0,
    credito3: Number(porTipo.CREDITO_3) || 0, sinTipo: Number(porTipo.SIN_TIPO) || 0,
    inicial, ...mov, esperado, contado,
    diferencia: c.closingDifference !== null ? Number(c.closingDifference) : contado !== null ? contado - esperado : null,
    motivo: typeof foto?.motivo === "string" ? foto.motivo : "",
    fondo: typeof foto?.fondo === "number" ? foto.fondo : null,
    aRetirar: typeof foto?.aRetirar === "number" ? foto.aRetirar : null,
  };
}
type Numeros = ReturnType<typeof numeros>;

const PLATA = '"$"#,##0;[Red]-"$"#,##0;"$"0';
const USD = '"US$"#,##0';
const GRIS = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F4" } } as const;
const NEGRO = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0A0A" } } as const;
const LINEA = { top: { style: "thin", color: { argb: "FFD1D1D1" } } } as const;

function encabezado(fila: ExcelJS.Row) {
  fila.height = 22;
  fila.eachCell((c) => { c.fill = NEGRO; c.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } }; c.alignment = { ...c.alignment, vertical: "middle" }; });
}

// suma: si tiene sentido sumarlo entre cierres (el monto inicial o lo contado, no).
type Linea = { t: string; v?: (n: Numeros) => number | null; suma?: boolean; fuerte?: boolean; formato?: string; seccion?: boolean; opcional?: boolean };
const LINEAS: Linea[] = [
  { t: "VENTAS", seccion: true },
  { t: "Cantidad de ventas", v: (n) => n.ventas, suma: true, formato: "0" },
  { t: "Efectivo", v: (n) => n.EFECTIVO, suma: true },
  { t: "Tarjeta", v: (n) => n.TARJETA, suma: true },
  { t: "   Débito", v: (n) => n.debito, suma: true, opcional: true },
  { t: "   Crédito 1 pago", v: (n) => n.credito1, suma: true, opcional: true },
  { t: "   Crédito 3 cuotas", v: (n) => n.credito3, suma: true, opcional: true },
  { t: "   Sin tipo cargado", v: (n) => n.sinTipo, suma: true, opcional: true },
  { t: "Transferencia", v: (n) => n.TRANSFERENCIA, suma: true },
  { t: "Dólares (en pesos)", v: (n) => n.DOLARES, suma: true, opcional: true },
  { t: "Total vendido", v: (n) => n.total, suma: true, fuerte: true },
  { t: "EFECTIVO EN CAJA", seccion: true },
  { t: "Monto inicial", v: (n) => n.inicial },
  { t: "Ingresos", v: (n) => n.ingresos, suma: true },
  { t: "Retiros", v: (n) => 0 - n.retiros, suma: true },
  { t: "Gastos", v: (n) => 0 - n.gastos, suma: true },
  { t: "Efectivo esperado", v: (n) => n.esperado },
  { t: "Efectivo contado", v: (n) => n.contado },
  { t: "Diferencia", v: (n) => n.diferencia, suma: true, fuerte: true },
  { t: "Fondo que quedó", v: (n) => n.fondo },
  { t: "A retirar", v: (n) => n.aRetirar, suma: true },
  { t: "Además, dólares billete", v: (n) => n.usd, suma: true, opcional: true, formato: USD },
];

export async function excelCaja(cierres: Cierre[]): Promise<ArrayBuffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = "Member Club";
  libro.calcProperties.fullCalcOnLoad = true;
  const nums = cierres.map(numeros);
  const varios = cierres.length > 1;

  // ---------- Resumen
  const r = libro.addWorksheet("Resumen", { views: [{ state: "frozen", xSplit: 1, ySplit: 1, showGridLines: false }], pageSetup: { orientation: varios ? "landscape" : "portrait", fitToPage: true, fitToHeight: 0 } });
  const dia = (d: Date) => d.toLocaleDateString("es-AR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: AR }).replace("-", "/");
  const hora = (d: Date) => d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: AR });
  encabezado(r.addRow(["Cierre de caja", ...cierres.map((c) => dia(c.closedAt!)), ...(varios ? ["TOTAL"] : [])]));
  r.addRow(["Abierta", ...cierres.map((c) => dia(c.openedAt) + " " + hora(c.openedAt))]);
  r.addRow(["Cerrada", ...cierres.map((c) => dia(c.closedAt!) + " " + hora(c.closedAt!))]);
  r.addRow(["Cerró", ...cierres.map((c) => c.closedByName || "")]);
  for (const l of LINEAS) {
    if (l.seccion) {
      const f = r.addRow([l.t]);
      for (let i = 1; i <= cierres.length + 1 + (varios ? 1 : 0); i++) f.getCell(i).fill = GRIS;
      f.font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF737373" } };
      continue;
    }
    const vals = nums.map(l.v!);
    if (l.opcional && vals.every((v) => !v)) continue;
    const f = r.addRow([l.t, ...vals]);
    if (varios && l.suma) {
      const ultima = r.getColumn(cierres.length + 1).letter;
      const total = vals.reduce((a: number, v) => a + (v || 0), 0);
      // En 0 va el numero solo: la vista previa del celu muestra vacia una formula que da 0.
      f.getCell(cierres.length + 2).value = total ? { formula: `SUM(B${f.number}:${ultima}${f.number})`, result: total } : 0;
    }
    for (let i = 2; i <= cierres.length + 2; i++) {
      f.getCell(i).numFmt = l.formato ?? PLATA;
      if (i === cierres.length + 2) f.getCell(i).font = { name: "Calibri", size: 11, bold: true };
    }
    if (l.fuerte) { f.font = { name: "Calibri", size: 11, bold: true }; f.eachCell((c) => { c.border = LINEA; }); }
  }
  if (nums.some((n) => n.motivo)) {
    const f = r.addRow(["Motivo de la diferencia", ...nums.map((n) => n.motivo)]);
    for (let i = 2; i <= cierres.length + 1; i++) f.getCell(i).alignment = { wrapText: true, vertical: "top", horizontal: "right" };
  }
  r.getColumn(1).width = 26;
  for (let i = 2; i <= cierres.length + 2; i++) r.getColumn(i).width = 18;
  r.eachRow((f) => f.eachCell((c, i) => { if (i > 1) c.alignment = { horizontal: "right", ...c.alignment }; }));

  // ---------- Ventas (las anuladas quedan a la vista, pero sin montos: no suman)
  const v = libro.addWorksheet("Ventas", { views: [{ state: "frozen", ySplit: 1 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToHeight: 0 } });
  v.columns = [
    { header: "Cierre", width: 12, style: { numFmt: "dd/mm/yyyy" } },
    { header: "Fecha y hora", width: 17, style: { numFmt: "dd/mm/yyyy hh:mm" } },
    { header: "Venta", width: 9, style: { alignment: { horizontal: "center", vertical: "top" } } }, { header: "Cliente", width: 24 }, { header: "Productos", width: 52 }, { header: "Pago", width: 30 },
    { header: "Efectivo", width: 14, style: { numFmt: PLATA } }, { header: "Tarjeta", width: 14, style: { numFmt: PLATA } },
    { header: "Transferencia", width: 14, style: { numFmt: PLATA } }, { header: "Dólares (en $)", width: 15, style: { numFmt: PLATA } },
    { header: "US$", width: 10, style: { numFmt: USD } }, { header: "Total", width: 14, style: { numFmt: PLATA } },
    { header: "Estado", width: 11, style: { alignment: { horizontal: "center" } } }, { header: "Nota", width: 40 },
  ];
  encabezado(v.getRow(1));
  ["G", "H", "I", "J", "K", "L"].forEach((col) => { v.getCell(col + "1").alignment = { horizontal: "right", vertical: "middle" }; });
  const suma = [0, 0, 0, 0, 0, 0];
  for (const c of cierres) for (const o of c.orders) {
    const anulada = o.status === "CANCELLED";
    const total = Number(o.total), b = breakdown(o.paymentMethod, o.paymentSplit, total);
    const montos = anulada ? Array<null>(6).fill(null) : [b.EFECTIVO, b.TARJETA, b.TRANSFERENCIA, b.DOLARES, b.DOLARES > 0 ? readDolares(o.paymentSplit).usd : null, total];
    montos.forEach((m, i) => { suma[i] += m || 0; });
    const f = v.addRow([
      horaAR(c.closedAt!), horaAR(o.createdAt), o.orderNumber,
      [o.guestFirstName, o.guestLastName].filter(Boolean).join(" "),
      o.items.map((i) => (i.quantity > 1 ? i.quantity + " x " : "") + i.productName + " (" + i.size + ")").join(", "),
      paymentLabel(o.paymentMethod || "EFECTIVO", o.paymentSplit), ...montos, anulada ? "Anulada" : "OK", o.notes || "",
    ]);
    f.eachCell((c) => { c.alignment = { ...c.alignment, vertical: "top" }; });
    f.getCell(13).alignment = { horizontal: "center", vertical: "top" };
    f.getCell(14).alignment = { wrapText: true, vertical: "top" };
    f.getCell(5).alignment = { wrapText: true, vertical: "top" };
    f.getCell(6).alignment = { wrapText: true, vertical: "top" };
    if (anulada) f.font = { name: "Calibri", size: 11, color: { argb: "FFA3A3A3" }, strike: true };
  }
  const ultima = v.rowCount;
  if (ultima > 1) {
    v.autoFilter = { from: "A1", to: "N" + ultima };
    const f = v.addRow(["TOTAL"]);
    ["G", "H", "I", "J", "K", "L"].forEach((col, i) => { f.getCell(col).value = suma[i] ? { formula: `SUM(${col}2:${col}${ultima})`, result: suma[i] } : 0; });
    f.font = { name: "Calibri", size: 11, bold: true };
    for (let i = 1; i <= 14; i++) f.getCell(i).border = LINEA;
  }

  // ---------- Retiros, gastos e ingresos
  if (cierres.some((c) => c.cashMovements.length)) {
    const m = libro.addWorksheet("Movimientos", { views: [{ state: "frozen", ySplit: 1 }], pageSetup: { fitToPage: true, fitToHeight: 0 } });
    m.columns = [
      { header: "Cierre", width: 12, style: { numFmt: "dd/mm/yyyy" } }, { header: "Fecha y hora", width: 17, style: { numFmt: "dd/mm/yyyy hh:mm" } },
      { header: "Tipo", width: 11, style: { alignment: { horizontal: "center" } } }, { header: "Detalle", width: 40 }, { header: "Cargó", width: 20 }, { header: "Monto", width: 14, style: { numFmt: PLATA } },
    ];
    encabezado(m.getRow(1));
    m.getCell("F1").alignment = { horizontal: "right", vertical: "middle" };
    for (const c of cierres) for (const x of c.cashMovements) {
      m.addRow([horaAR(c.closedAt!), horaAR(x.createdAt), CASH_MOVEMENT_LABELS[x.type] || x.type, x.note, x.createdByName || "", Number(x.amount) * (x.type === "INGRESO" ? 1 : -1)]);
    }
  }

  return (await libro.xlsx.writeBuffer()) as ArrayBuffer;
}
