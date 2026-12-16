export const dynamic = "force-dynamic";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { breakdown, paymentLabel } from "@/lib/payment-split";
import { netoMovimientos, CASH_MOVEMENT_LABELS } from "@/lib/cashMovements";
import ResumenCierre, { type DatosCierre } from "@/components/pos/ResumenCierre";

const PAYMENT_LABELS: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
};

export default async function CashHistoryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const session = await prisma.cashRegisterSession.findUnique({
    where: { id },
    include: {
      openedBy: { select: { firstName: true, lastName: true } },
      cashMovements: { orderBy: { createdAt: "asc" } },
      orders: {
        orderBy: { createdAt: "desc" },
        include: { items: { select: { quantity: true } } },
      },
    },
  });

  if (!session) notFound();

  const openingAmount = Number(session.openingAmount);
  const totals: Record<string, number> = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0 };
  let totalSales = 0;
  let validOrderCount = 0;
  for (const o of session.orders) {
    if (o.status === "CANCELLED") continue; // no cuenta para los totales de caja
    const amount = Number(o.total);
    const b = breakdown(o.paymentMethod, o.paymentSplit, amount);
    totals.EFECTIVO += b.EFECTIVO;
    totals.TARJETA += b.TARJETA;
    totals.TRANSFERENCIA += b.TRANSFERENCIA;
    totalSales += amount;
    validOrderCount += 1;
  }
  // Cajas cerradas con la foto del cierre guardada: se muestra lo que se cerro
  // (las viejas, sin foto, se recalculan como antes).
  const foto = (session.closingTotals ?? null) as (Partial<Omit<DatosCierre, "totals">> & { EFECTIVO?: number; TARJETA?: number; TRANSFERENCIA?: number }) | null;
  if (foto) {
    totals.EFECTIVO = Number(foto.EFECTIVO) || 0;
    totals.TARJETA = Number(foto.TARJETA) || 0;
    totals.TRANSFERENCIA = Number(foto.TRANSFERENCIA) || 0;
  }
  const mov = netoMovimientos(session.cashMovements);
  const expectedCash = session.expectedCash !== null ? Number(session.expectedCash) : openingAmount + totals.EFECTIVO + mov.neto;
  const counted = session.closingAmountCounted !== null ? Number(session.closingAmountCounted) : null;
  const difference = session.closingDifference !== null ? Number(session.closingDifference) : counted !== null ? counted - expectedCash : null;

  const resumen: DatosCierre | null = session.closedAt && counted !== null ? {
    closedAt: session.closedAt,
    closedByName: session.closedByName,
    orderCount: validOrderCount,
    totals: { EFECTIVO: totals.EFECTIVO, TARJETA: totals.TARJETA, TRANSFERENCIA: totals.TRANSFERENCIA },
    tarjetaPorTipo: foto?.tarjetaPorTipo,
    posnet: foto?.posnet,
    transferenciasPendientes: foto?.transferenciasPendientes,
    openingAmount,
    mov,
    expectedCash,
    counted,
    difference: difference ?? 0,
    motivo: foto?.motivo,
    fondo: foto?.fondo,
    aRetirar: foto?.aRetirar,
    billetes: foto?.billetes,
    anulaciones: foto?.anulaciones,
  } : null;

  return (
    <div className="cierre-detalle" style={{ maxWidth: "900px" }}>
      <style>{`.cierre-detalle { padding: 48px; } @media (max-width: 768px) { .cierre-detalle { padding: 20px 16px; } }`}</style>
      <Link href="/admin/pos/cash-history" style={{ fontSize: "12px", color: "#737373", textDecoration: "none", letterSpacing: "0.06em", textTransform: "uppercase" }}>
        ← Volver a cierres de caja
      </Link>

      <div style={{ marginTop: "12px", marginBottom: "32px" }}>
        <h1 style={{ fontSize: "24px", fontWeight: "700", letterSpacing: "-0.02em", marginBottom: "4px" }}>
          Caja del {new Date(session.closedAt ?? session.openedAt).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" })}
        </h1>
        <p style={{ fontSize: "13px", color: "#737373" }}>
          Abierta por {session.openedBy.firstName} {session.openedBy.lastName} el{" "}
          {new Date(session.openedAt).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })}
          {session.closedAt && (
            <>
              {" · Cerrada"}
              {session.closedByName ? " por " + session.closedByName : ""}
              {" el "}
              {new Date(session.closedAt).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })}
            </>
          )}
        </p>
      </div>

      {/* Cerrada: el mismo resumen que se ve al cerrar (posnet, transferencias, fondo, motivo),
          para volver a imprimirlo o mandarlo. Abierta: los totales hasta ahora. */}
      {resumen ? (
        <div style={{ backgroundColor: "white", border: "1px solid #E8E8E8", padding: "20px", maxWidth: "460px", marginBottom: "32px" }}>
          <ResumenCierre r={resumen} />
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "16px", marginBottom: "32px" }}>
          <div style={{ backgroundColor: "white", border: "1px solid #E8E8E8", padding: "20px" }}>
            <h2 style={{ fontSize: "12px", fontWeight: "600", letterSpacing: "0.1em", textTransform: "uppercase", color: "#737373", marginBottom: "16px" }}>Ventas por metodo</h2>
            {(["EFECTIVO", "TARJETA", "TRANSFERENCIA"] as const).map((m) => (
              <div key={m} style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
                <span>{PAYMENT_LABELS[m]}</span>
                <span style={{ fontWeight: "600" }}>${totals[m].toLocaleString("es-AR")}</span>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "14px", fontWeight: "700", marginTop: "10px", paddingTop: "10px", borderTop: "1px solid #E8E8E8" }}>
              <span>Total ({validOrderCount} ventas)</span>
              <span>${totalSales.toLocaleString("es-AR")}</span>
            </div>
          </div>

          <div style={{ backgroundColor: "white", border: "1px solid #E8E8E8", padding: "20px" }}>
            <h2 style={{ fontSize: "12px", fontWeight: "600", letterSpacing: "0.1em", textTransform: "uppercase", color: "#737373", marginBottom: "16px" }}>Arqueo de efectivo</h2>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
              <span>Monto inicial</span>
              <span style={{ fontWeight: "600" }}>${openingAmount.toLocaleString("es-AR")}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
              <span>Ventas en efectivo</span>
              <span style={{ fontWeight: "600" }}>${totals.EFECTIVO.toLocaleString("es-AR")}</span>
            </div>
            {mov.ingresos > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
                <span>Ingresos</span>
                <span style={{ fontWeight: "600" }}>+${mov.ingresos.toLocaleString("es-AR")}</span>
              </div>
            )}
            {mov.retiros + mov.gastos > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
                <span>Retiros y gastos</span>
                <span style={{ fontWeight: "600", color: "#DC2626" }}>-${(mov.retiros + mov.gastos).toLocaleString("es-AR")}</span>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
              <span>Efectivo esperado</span>
              <span style={{ fontWeight: "600" }}>${expectedCash.toLocaleString("es-AR")}</span>
            </div>
            {counted !== null ? (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
                  <span>Efectivo contado</span>
                  <span style={{ fontWeight: "600" }}>${counted.toLocaleString("es-AR")}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "14px", fontWeight: "700", marginTop: "10px", paddingTop: "10px", borderTop: "1px solid #E8E8E8" }}>
                  <span>Diferencia</span>
                  <span style={{ color: difference === 0 ? "#16A34A" : "#DC2626" }}>
                    {difference !== null && difference > 0 ? "+" : ""}${(difference ?? 0).toLocaleString("es-AR")}
                  </span>
                </div>
              </>
            ) : (
              <p style={{ fontSize: "12px", color: "#D97706", marginTop: "10px" }}>Caja todavia abierta, sin cerrar</p>
            )}
          </div>
        </div>
      )}

      {session.cashMovements.length > 0 && (
        <>
          <h2 style={{ fontSize: "13px", fontWeight: "600", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "16px", color: "#737373" }}>Retiros, gastos e ingresos</h2>
          <div style={{ backgroundColor: "white", border: "1px solid #E8E8E8", marginBottom: "32px" }}>
            {session.cashMovements.map((m) => (
              <div key={m.id} style={{ display: "flex", justifyContent: "space-between", gap: "12px", padding: "12px 16px", borderBottom: "1px solid #F4F4F4", fontSize: "13px" }}>
                <span>
                  <b>{CASH_MOVEMENT_LABELS[m.type] || m.type}</b> · {m.note}
                  <span style={{ color: "#737373" }}>
                    {" · "}{new Date(m.createdAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })}
                    {m.createdByName ? " · " + m.createdByName.split(" ")[0] : ""}
                  </span>
                </span>
                <span style={{ fontWeight: 600, color: m.type === "INGRESO" ? "#16A34A" : "#DC2626", whiteSpace: "nowrap" }}>
                  {m.type === "INGRESO" ? "+" : "-"}${Number(m.amount).toLocaleString("es-AR")}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <h2 style={{ fontSize: "13px", fontWeight: "600", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "16px", color: "#737373" }}>Ventas del turno</h2>
      <div style={{ backgroundColor: "white", border: "1px solid #E8E8E8" }}>
        {session.orders.map((o) => {
          const voided = o.status === "CANCELLED";
          return (
            <div key={o.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: "1px solid #F4F4F4", opacity: voided ? 0.5 : 1 }}>
              <div>
                <p style={{ fontSize: "13px", fontWeight: "600", textDecoration: voided ? "line-through" : "none" }}>
                  Venta #{o.orderNumber} · {o.items.reduce((s, i) => s + i.quantity, 0)} productos
                  {voided && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: "700", color: "#DC2626", textDecoration: "none" }}>ANULADA</span>}
                </p>
                <p style={{ fontSize: "11px", color: "#737373" }}>
                  {new Date(o.createdAt).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })} · {paymentLabel(o.paymentMethod || "EFECTIVO", o.paymentSplit)}{o.sellerName ? " · " + o.sellerName.split(" ")[0] : ""}
                </p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                <span style={{ fontSize: "13px", fontWeight: "700", textDecoration: voided ? "line-through" : "none" }}>${Number(o.total).toLocaleString("es-AR")}</span>
                <a
                  href={"/admin/pos/receipt/" + o.id}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: "12px", fontWeight: "600", color: "#0A0A0A", textDecoration: "underline" }}
                >
                  Comprobante
                </a>
              </div>
            </div>
          );
        })}
        {session.orders.length === 0 && (
          <div style={{ padding: "32px", textAlign: "center", fontSize: "13px", color: "#737373" }}>
            No hubo ventas en este turno
          </div>
        )}
      </div>
    </div>
  );
}
