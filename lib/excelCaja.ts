// Excel de los cierres de caja: uno solo o todos los de un rango de dias (ej. una semana).
// Hojas: el cierre (o los cierres, uno por columna), las ventas con la foto de cada producto,
// y los gastos y retiros si hubo.
import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { bajarFotos } from "@/lib/fotosExcel";
import { VENTA_ITEMS_SELECT } from "@/components/pos/VentaFila";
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
          items: VENTA_ITEMS_SELECT,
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
    pendientes: (Array.isArray(foto?.transferenciasPendientes) ? foto.transferenciasPendientes : []) as { orderNumber: number; monto: number }[],
    aRetirar: typeof foto?.aRetirar === "number" ? foto.aRetirar : null,
  };
}
type Numeros = ReturnType<typeof numeros>;

const PLATA = '"$"#,##0;[Red]-"$"#,##0;"$"0';
const USD = '"US$"#,##0';
const relleno = (argb: string) => ({ type: "pattern", pattern: "solid", fgColor: { argb } }) as const;
const NEGRO = relleno("FF0A0A0A"), GRIS = relleno("FFF4F4F4");
const LINEA = { bottom: { style: "thin", color: { argb: "FFE8E8E8" } } } as const;
const letra = (x: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: "Calibri", size: 11, color: { argb: "FF0A0A0A" }, ...x });
const SUAVE = { argb: "FF737373" }, BLANCO = { argb: "FFFFFFFF" }, APAGADO = { argb: "FFA3A3A3" };

const enAR = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("es-AR", { ...o, timeZone: AR });
const hora = (d: Date) => d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: AR });
const diaCorto = (d: Date) => enAR(d, { weekday: "short", day: "2-digit", month: "2-digit" }).replace("-", "/");
const diaLargo = (d: Date) => { const t = enAR(d, { weekday: "long", day: "numeric", month: "long" }); return t[0].toUpperCase() + t.slice(1); };
const plata = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("es-AR");
const cuantas = (n: number) => n + (n === 1 ? " venta" : " ventas");
// En 0 va el numero solo: la vista previa del celu muestra vacia una formula que da 0.
const sumar = (formula: string, result: number) => (result ? { formula, result } : 0);

// Titulo arriba y banda negra con el total vendido, de la columna 1 a la `fin`.
function portada(h: ExcelJS.Worksheet, fin: number, bajada: string, texto: string, total: number) {
  h.mergeCells(1, 1, 1, fin);
  h.getCell(1, 1).value = "Member Club";
  h.getCell(1, 1).font = letra({ size: 20, bold: true });
  h.getRow(1).height = 30;
  h.mergeCells(2, 1, 2, fin);
  h.getCell(2, 1).value = bajada;
  h.getCell(2, 1).font = letra({ color: SUAVE });
  h.getRow(2).height = 18;
  h.getRow(3).height = 8;
  for (let i = 1; i <= fin; i++) h.getCell(4, i).fill = NEGRO;
  h.getCell(4, 1).value = texto;
  h.getCell(4, 1).font = letra({ size: 12, color: BLANCO });
  h.getCell(4, 1).alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  h.getCell(4, fin).value = total;
  h.getCell(4, fin).numFmt = '"$"#,##0';
  h.getCell(4, fin).font = letra({ size: 18, bold: true, color: BLANCO });
  h.getCell(4, fin).alignment = { horizontal: "right", vertical: "middle", indent: 1 };
  h.getRow(4).height = 36;
  h.getRow(5).height = 12;
}

type Dato = { t: string; v: number | string | null; f?: string; fuerte?: boolean; menor?: boolean };

// ---------- Un solo cierre: todo a la vista en una pagina
function hojaCierre(libro: ExcelJS.Workbook, c: Cierre, n: Numeros) {
  const h = libro.addWorksheet("Cierre", { views: [{ showGridLines: false }], pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToHeight: 1, horizontalCentered: true } });
  [26, 17, 3, 26, 17].forEach((w, i) => { h.getColumn(i + 1).width = w; });
  const abrio = enAR(c.openedAt, { day: "2-digit", month: "2-digit" }) + " " + hora(c.openedAt);
  portada(h, 5, "Cierre de caja · " + diaLargo(c.closedAt!) + " · abierta " + abrio + " · cerrada " + hora(c.closedAt!) + (c.closedByName ? " por " + c.closedByName : ""), "Total vendido (" + cuantas(n.ventas) + ")", n.total);

  const si = (v: number | null, d: Dato) => (v ? [d] : []);
  const pagos: Dato[] = [
    { t: "Efectivo", v: n.EFECTIVO }, { t: "Transferencia", v: n.TRANSFERENCIA }, { t: "Tarjeta", v: n.TARJETA },
    ...si(n.debito, { t: "Débito", v: n.debito, menor: true }), ...si(n.credito1, { t: "Crédito 1 pago", v: n.credito1, menor: true }),
    ...si(n.credito3, { t: "Crédito 3 cuotas", v: n.credito3, menor: true }), ...si(n.sinTipo, { t: "Sin tipo cargado", v: n.sinTipo, menor: true }),
    ...si(n.DOLARES, { t: "Dólares (US$" + n.usd.toLocaleString("es-AR") + ")", v: n.DOLARES }),
  ];
  const caja: Dato[] = [
    { t: "Monto inicial", v: n.inicial }, { t: "Ventas en efectivo", v: n.EFECTIVO },
    ...si(n.ingresos, { t: "Ingresos", v: n.ingresos }), ...si(n.gastos, { t: "Gastos", v: -n.gastos }), ...si(n.retiros, { t: "Retiros", v: -n.retiros }),
    { t: "Esperado", v: n.esperado }, { t: "Contado", v: n.contado }, { t: "Diferencia", v: n.diferencia, fuerte: true },
    ...(n.fondo !== null ? [{ t: "Fondo que quedó", v: n.fondo }, { t: "A retirar", v: n.aRetirar }] : []),
    ...si(n.usd, { t: "Además, en billetes", v: n.usd, f: USD, fuerte: true }),
  ];
  const bloque = (col: number, titulo: string, datos: Dato[]) => {
    h.getCell(6, col).value = titulo;
    [col, col + 1].forEach((i) => { h.getCell(6, i).fill = GRIS; h.getCell(6, i).font = letra({ bold: true }); });
    datos.forEach((d, i) => {
      const a = h.getCell(7 + i, col), b = h.getCell(7 + i, col + 1);
      a.value = d.t; b.value = d.v; b.numFmt = d.f ?? PLATA;
      const color = d.t === "Diferencia" ? { argb: Math.abs(n.diferencia || 0) < 1 ? "FF15803D" : "FFB91C1C" } : d.menor ? SUAVE : undefined;
      a.font = letra({ bold: d.fuerte, ...(d.menor ? { color: SUAVE } : {}) });
      b.font = letra({ bold: d.fuerte, ...(color ? { color } : {}) });
      a.alignment = { horizontal: "left", vertical: "middle", indent: d.menor ? 2 : 0 }; b.alignment = { horizontal: "right", vertical: "middle" };
      a.border = LINEA; b.border = LINEA;
    });
  };
  bloque(1, "Cómo pagaron", pagos);
  bloque(4, "Efectivo en caja", caja);
  const ultima = 6 + Math.max(pagos.length, caja.length);
  for (let i = 6; i <= ultima; i++) h.getRow(i).height = 20;

  const avisos = [
    n.motivo && "Motivo de la diferencia: " + n.motivo,
    n.pendientes.length > 0 && "Transferencias sin verificar: " + n.pendientes.map((x) => "#" + x.orderNumber + " " + plata(x.monto)).join(", "),
  ].filter((x): x is string => !!x);
  avisos.forEach((t, i) => {
    const f = ultima + 2 + i;
    h.mergeCells(f, 1, f, 5);
    h.getCell(f, 1).value = t;
    h.getCell(f, 1).font = letra();
    h.getCell(f, 1).alignment = { wrapText: true, vertical: "top" };
    h.getRow(f).height = 16 * Math.ceil(t.length / 85) + 4;
  });
}

// ---------- Varios cierres: una columna por cierre y el total al final
// suma: si tiene sentido sumarlo entre cierres (el monto inicial o lo contado, no).
type Linea = { t: string; v?: (n: Numeros) => number | null; suma?: boolean; fuerte?: boolean; menor?: boolean; formato?: string; opcional?: boolean };
const LINEAS: Linea[] = [
  { t: "Ventas" },
  { t: "Cantidad", v: (n) => n.ventas, suma: true, formato: "0" },
  { t: "Efectivo", v: (n) => n.EFECTIVO, suma: true },
  { t: "Transferencia", v: (n) => n.TRANSFERENCIA, suma: true },
  { t: "Tarjeta", v: (n) => n.TARJETA, suma: true },
  { t: "Débito", v: (n) => n.debito, suma: true, opcional: true, menor: true },
  { t: "Crédito 1 pago", v: (n) => n.credito1, suma: true, opcional: true, menor: true },
  { t: "Crédito 3 cuotas", v: (n) => n.credito3, suma: true, opcional: true, menor: true },
  { t: "Sin tipo cargado", v: (n) => n.sinTipo, suma: true, opcional: true, menor: true },
  { t: "Dólares (en pesos)", v: (n) => n.DOLARES, suma: true, opcional: true },
  { t: "Total vendido", v: (n) => n.total, suma: true, fuerte: true },
  { t: "Efectivo en caja" },
  { t: "Monto inicial", v: (n) => n.inicial },
  { t: "Ingresos", v: (n) => n.ingresos, suma: true, opcional: true },
  { t: "Gastos", v: (n) => 0 - n.gastos, suma: true, opcional: true },
  { t: "Retiros", v: (n) => 0 - n.retiros, suma: true, opcional: true },
  { t: "Esperado", v: (n) => n.esperado },
  { t: "Contado", v: (n) => n.contado },
  { t: "Diferencia", v: (n) => n.diferencia, suma: true, fuerte: true },
  { t: "Fondo que quedó", v: (n) => n.fondo, opcional: true },
  { t: "A retirar", v: (n) => n.aRetirar, suma: true, opcional: true },
  { t: "Además, dólares billete", v: (n) => n.usd, suma: true, opcional: true, formato: USD },
];

function hojaCierres(libro: ExcelJS.Workbook, cierres: Cierre[], nums: Numeros[]) {
  const h = libro.addWorksheet("Cierres", { views: [{ state: "frozen", xSplit: 1, ySplit: 6, showGridLines: false }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToHeight: 1 } });
  const fin = cierres.length + 2, ultima = h.getColumn(fin - 1).letter;
  h.getColumn(1).width = 26;
  for (let i = 2; i <= fin; i++) h.getColumn(i).width = 17;
  const ventas = nums.reduce((a, n) => a + n.ventas, 0), total = nums.reduce((a, n) => a + n.total, 0);
  portada(h, fin, cierres.length + " cierres de caja · del " + diaCorto(cierres[0].closedAt!) + " al " + diaCorto(cierres[cierres.length - 1].closedAt!), "Total (" + cuantas(ventas) + ")", total);

  const cab = h.getRow(6);
  cab.values = ["Cierre", ...cierres.map((c) => diaCorto(c.closedAt!) + " " + hora(c.closedAt!)), "Total"];
  cab.height = 22;
  for (let i = 1; i <= fin; i++) Object.assign(cab.getCell(i), { fill: NEGRO, font: letra({ bold: true, color: BLANCO }), alignment: { horizontal: i > 1 ? "right" : "left", vertical: "middle" } });

  for (const l of LINEAS) {
    const vals = l.v ? nums.map(l.v) : [];
    if (l.opcional && vals.every((v) => !v)) continue;
    const f = h.addRow([l.t, ...vals]);
    f.height = 20;
    if (l.v && l.suma) f.getCell(fin).value = sumar(`SUM(B${f.number}:${ultima}${f.number})`, vals.reduce((a: number, v) => a + (v || 0), 0));
    for (let i = 1; i <= fin; i++) {
      const c = f.getCell(i);
      if (!l.v) { c.fill = GRIS; c.font = letra({ bold: true }); c.alignment = { vertical: "middle" }; continue; }
      c.font = letra({ bold: l.fuerte || i === fin, ...(l.menor && i < fin ? { color: SUAVE } : {}) });
      c.alignment = i === 1 ? { horizontal: "left", vertical: "middle", indent: l.menor ? 2 : 0 } : { horizontal: "right", vertical: "middle" };
      c.border = LINEA;
      if (i > 1) c.numFmt = l.formato ?? PLATA;
    }
  }
  if (nums.some((n) => n.motivo)) {
    const f = h.addRow(["Motivo de la diferencia", ...nums.map((n) => n.motivo)]);
    f.height = 16 * Math.max(...nums.map((n) => Math.ceil(n.motivo.length / 16)), 1) + 4;
    for (let i = 1; i < fin; i++) { f.getCell(i).font = letra({ size: 10 }); f.getCell(i).alignment = { wrapText: true, vertical: "top", horizontal: i > 1 ? "right" : "left" }; }
  }
}

// ---------- Ventas: una fila por producto, con su foto. Los datos de la venta y el total van
// solo en la primera fila, asi no se suma doble. Las anuladas se ven en gris y sin monto.
async function hojaVentas(libro: ExcelJS.Workbook, cierres: Cierre[], nums: Numeros[]) {
  const h = libro.addWorksheet("Ventas", { views: [{ state: "frozen", ySplit: 1, showGridLines: false }], pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToHeight: 0, printTitlesRow: "1:1" } });
  h.columns = [{ header: "Foto", width: 11 }, { header: "Producto", width: 40 }, { header: "Cliente", width: 26 }, { header: "Pago", width: 30 }, { header: "Total", width: 15 }];
  const cab = h.getRow(1);
  cab.height = 24;
  cab.eachCell((c, i) => Object.assign(c, { fill: NEGRO, font: letra({ bold: true, color: BLANCO }), alignment: { horizontal: i === 5 ? "right" : i === 1 ? "center" : "left", vertical: "middle" } }));

  const fotos = await bajarFotos(cierres.flatMap((c) => c.orders.flatMap((o) => o.items.map((i) => i.product.images[0]?.url))));
  const ids = new Map<string, number>(); // la misma foto se guarda una sola vez en el archivo
  let suma = 0;

  cierres.forEach((c, k) => {
    if (cierres.length > 1) {
      const f = h.addRow([diaLargo(c.closedAt!) + " · " + cuantas(nums[k].ventas) + " · " + plata(nums[k].total)]);
      h.mergeCells(f.number, 1, f.number, 5);
      f.height = 24;
      Object.assign(f.getCell(1), { fill: GRIS, font: letra({ bold: true }), alignment: { horizontal: "left", vertical: "middle", indent: 1 } });
    }
    for (const o of c.orders) {
      const anulada = o.status === "CANCELLED", total = Number(o.total);
      if (!anulada) suma += total;
      const color = anulada ? APAGADO : undefined;
      const fuerte = letra({ bold: true, strike: anulada, ...(color ? { color } : {}) }), chico = letra({ size: 10, color: color ?? SUAVE });
      const cliente = [o.guestFirstName, o.guestLastName].filter(Boolean).join(" ") || "Sin nombre";
      const items = o.items.length ? o.items : [null];
      items.forEach((it, j) => {
        const primera = j === 0, ultimaFila = j === items.length - 1;
        const nota = ultimaFila && o.notes ? "Nota: " + o.notes : "";
        const f = h.addRow([]);
        const nombre = it ? (it.quantity > 1 ? it.quantity + " × " : "") + it.productName : "Sin productos";
        f.getCell(2).value = { richText: [
          { font: fuerte, text: nombre },
          ...(it ? [{ font: chico, text: "\nTalle " + it.size }] : []),
          ...(nota ? [{ font: letra({ size: 10, italic: true, ...(color ? { color } : {}) }), text: "\n" + nota }] : []),
        ] };
        if (primera) {
          const pago = paymentLabel(o.paymentMethod || "EFECTIVO", o.paymentSplit);
          f.getCell(3).value = { richText: [{ font: letra(color ? { color } : {}), text: cliente }, { font: chico, text: "\n#" + o.orderNumber + " · " + diaCorto(o.createdAt) + " " + hora(o.createdAt) }] };
          f.getCell(4).value = pago;
          f.getCell(4).font = letra(color ? { color } : {});
          f.getCell(5).value = anulada ? "Anulada" : total;
          f.getCell(5).numFmt = PLATA;
          f.getCell(5).font = letra({ bold: true, ...(color ? { color } : {}) });
        }
        for (let i = 1; i <= 5; i++) {
          f.getCell(i).alignment = { vertical: "middle", wrapText: true, horizontal: i === 5 ? "right" : "left" };
          if (ultimaFila) f.getCell(i).border = LINEA;
        }
        const renglones = Math.ceil(nombre.length / 36) + 1 + (nota ? nota.split("\n").reduce((a, x) => a + Math.ceil(x.length / 44), 0) : 0);
        f.height = Math.max(54, renglones * 15 + 8); // en puntos (54 = 72 px)

        const url = it?.product.images[0]?.url, jpg = url ? fotos.get(url) : undefined;
        if (url && jpg) {
          if (!ids.has(url)) ids.set(url, libro.addImage({ buffer: jpg as unknown as ExcelJS.Buffer, extension: "jpeg" }));
          // Anclada a la celda (en EMU, 9525 por px): si se filtra u oculta la fila, la foto se va con ella.
          const px = 9525, lado = 64, arriba = Math.max(4, (f.height / 0.75 - lado) / 2);
          const punto = (x: number, y: number) => ({ nativeCol: 0, nativeColOff: Math.round(x * px), nativeRow: f.number - 1, nativeRowOff: Math.round(y * px) });
          h.addImage(ids.get(url)!, { tl: punto(9, arriba), br: punto(9 + lado, arriba + lado), editAs: "twoCell" } as unknown as ExcelJS.ImageRange);
        }
      });
    }
  });

  if (h.rowCount === 1) { h.addRow(["", "No hubo ventas"]).getCell(2).font = letra({ color: SUAVE }); return; }
  const n = h.rowCount, f = h.addRow(["Total", "", "", "", sumar(`SUM(E2:E${n})`, suma)]);
  f.height = 28;
  for (let i = 1; i <= 5; i++) Object.assign(f.getCell(i), { fill: NEGRO, font: letra({ size: 13, bold: true, color: BLANCO }), alignment: { vertical: "middle", horizontal: i === 5 ? "right" : "left", indent: i === 1 ? 1 : 0 } });
  f.getCell(5).numFmt = '"$"#,##0';
}

// ---------- Gastos, retiros e ingresos de efectivo
function hojaMovimientos(libro: ExcelJS.Workbook, cierres: Cierre[]) {
  const h = libro.addWorksheet("Gastos y retiros", { views: [{ state: "frozen", ySplit: 1, showGridLines: false }], pageSetup: { paperSize: 9, fitToPage: true, fitToHeight: 0 } });
  h.columns = [{ header: "Fecha y hora", width: 18 }, { header: "Tipo", width: 12 }, { header: "Detalle", width: 46 }, { header: "Cargó", width: 20 }, { header: "Monto", width: 15 }];
  const cab = h.getRow(1);
  cab.height = 24;
  cab.eachCell((c, i) => Object.assign(c, { fill: NEGRO, font: letra({ bold: true, color: BLANCO }), alignment: { horizontal: i === 5 ? "right" : "left", vertical: "middle" } }));
  for (const c of cierres) for (const x of c.cashMovements) {
    const monto = Number(x.amount) * (x.type === "INGRESO" ? 1 : -1);
    const f = h.addRow([horaAR(x.createdAt), CASH_MOVEMENT_LABELS[x.type] || x.type, x.note, x.createdByName || "", monto || null]);
    f.height = Math.max(20, Math.ceil(x.note.length / 44) * 15 + 5);
    for (let i = 1; i <= 5; i++) Object.assign(f.getCell(i), { font: letra(monto ? {} : { color: APAGADO }), border: LINEA, alignment: { vertical: "middle", wrapText: i === 3, horizontal: i === 5 ? "right" : "left" } });
    f.getCell(1).numFmt = "dd/mm/yyyy hh:mm";
    f.getCell(5).numFmt = PLATA;
  }
}

export async function excelCaja(cierres: Cierre[]): Promise<ArrayBuffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = "Member Club";
  libro.calcProperties.fullCalcOnLoad = true;
  const nums = cierres.map(numeros);
  if (cierres.length === 1) hojaCierre(libro, cierres[0], nums[0]);
  else hojaCierres(libro, cierres, nums);
  await hojaVentas(libro, cierres, nums);
  if (cierres.some((c) => c.cashMovements.length)) hojaMovimientos(libro, cierres);
  return (await libro.xlsx.writeBuffer()) as ArrayBuffer;
}
