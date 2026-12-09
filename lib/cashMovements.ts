// Retiros, gastos e ingresos de efectivo de una caja: cuanto ajustan el efectivo esperado.
export const CASH_MOVEMENT_TYPES = ["RETIRO", "GASTO", "INGRESO"] as const;
export type CashMovementType = (typeof CASH_MOVEMENT_TYPES)[number];
export const CASH_MOVEMENT_LABELS: Record<string, string> = { RETIRO: "Retiro", GASTO: "Gasto", INGRESO: "Ingreso" };

// Neto: ingresos suman, retiros y gastos restan.
export function netoMovimientos(movs: { type: string; amount: unknown }[]) {
  let retiros = 0, gastos = 0, ingresos = 0;
  for (const m of movs) {
    const a = Number(m.amount) || 0;
    if (m.type === "RETIRO") retiros += a;
    else if (m.type === "GASTO") gastos += a;
    else if (m.type === "INGRESO") ingresos += a;
  }
  return { retiros, gastos, ingresos, neto: ingresos - retiros - gastos };
}
