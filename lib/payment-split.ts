// Pago dividido del punto de venta: una venta se puede cobrar en parte con
// efectivo, tarjeta y/o transferencia. En ese caso Order.paymentMethod es
// "MIXTO" y Order.paymentSplit guarda cuanto se pago con cada medio.

// DOLARES: billetes de dolar, guardados por su valor en pesos a la cotizacion del cobro
// (siempre adentro de un MIXTO, aunque pague todo en dolares). Van aparte de EFECTIVO
// para no descuadrar los pesos del cierre.
export const POS_METHODS = ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "DOLARES"] as const;
export type PosMethod = (typeof POS_METHODS)[number];
export type PaymentSplit = Partial<Record<PosMethod, number>>;

export const METHOD_LABELS: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  DOLARES: "Dólares",
  MERCADOPAGO: "Mercado Pago",
  MIXTO: "Pago dividido",
};

// Tipo de tarjeta (debito / credito en 1 pago / credito en 3 cuotas). Se guarda en
// el mismo JSON de paymentSplit con la clave "tarjeta" (readSplit la ignora porque
// no es un medio): asi no hizo falta migrar la base.
export const CARD_TYPES = ["DEBITO", "CREDITO_1", "CREDITO_3"] as const;
export type CardType = (typeof CARD_TYPES)[number];
export const CARD_LABELS: Record<CardType, string> = {
  DEBITO: "débito",
  CREDITO_1: "crédito 1 pago",
  CREDITO_3: "crédito 3 cuotas",
};
export function readCardType(raw: unknown): CardType | null {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>).tarjeta : null;
  return typeof v === "string" && (CARD_TYPES as readonly string[]).includes(v) ? (v as CardType) : null;
}

// Dolares de una venta, en el mismo JSON: "usd" (billetes), "cotizacion" (pesos por dolar)
// y "vuelto" (pesos que salieron de la caja si pago de mas en dolares).
export function readDolares(raw: unknown) {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  return { usd: n(o.usd), cotizacion: n(o.cotizacion), vuelto: n(o.vuelto) };
}
export const usdTxt = (n: number) => "US$" + n.toLocaleString("es-AR");

// Lee el JSON guardado y se queda solo con montos validos (> 0).
export function readSplit(raw: unknown): PaymentSplit {
  const out: PaymentSplit = {};
  if (!raw || typeof raw !== "object") return out;
  for (const m of POS_METHODS) {
    const v = Number((raw as Record<string, unknown>)[m]);
    if (Number.isFinite(v) && v > 0) out[m] = v;
  }
  return out;
}

// Cuanto entro por cada medio en una venta. Las ventas de un solo medio
// cuentan el total completo en ese medio (las viejas sin medio = efectivo,
// igual que antes).
export function breakdown(paymentMethod: string | null | undefined, paymentSplit: unknown, total: number): Record<PosMethod, number> {
  const res: Record<PosMethod, number> = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, DOLARES: 0 };
  if (paymentMethod === "MIXTO") {
    const s = readSplit(paymentSplit);
    for (const m of POS_METHODS) res[m] = s[m] || 0;
    res.EFECTIVO -= readDolares(paymentSplit).vuelto; // el vuelto sale de los pesos de la caja
    return res;
  }
  const m = (paymentMethod || "EFECTIVO") as PosMethod;
  if (m in res) res[m] = total;
  return res;
}

// Texto para mostrar: "Efectivo" o "Efectivo $30.000 + Tarjeta $50.000".
export function paymentLabel(paymentMethod: string | null | undefined, paymentSplit?: unknown): string {
  if (paymentMethod === "MIXTO") {
    const s = readSplit(paymentSplit);
    const card = readCardType(paymentSplit);
    const d = readDolares(paymentSplit);
    const parts = POS_METHODS.filter((m) => s[m]).map((m) =>
      m === "DOLARES" && d.usd ? "Dólares " + usdTxt(d.usd) + " (a $" + d.cotizacion.toLocaleString("es-AR") + ")" :
      METHOD_LABELS[m] + (m === "TARJETA" && card ? " " + CARD_LABELS[card] : "") + " $" + Math.round(s[m]!).toLocaleString("es-AR")
    );
    return parts.length ? parts.join(" + ") + (d.vuelto ? ", vuelto $" + Math.round(d.vuelto).toLocaleString("es-AR") : "") : METHOD_LABELS.MIXTO;
  }
  if (!paymentMethod) return "-";
  const card = paymentMethod === "TARJETA" ? readCardType(paymentSplit) : null;
  return (METHOD_LABELS[paymentMethod] || paymentMethod) + (card ? " " + CARD_LABELS[card] : "");
}
