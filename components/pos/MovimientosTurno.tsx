"use client";
import { useState } from "react";
import { CASH_MOVEMENT_LABELS } from "@/lib/cashMovements";

export type Movimiento = { id: string; type: string; amount: number; note: string; createdByName: string | null; createdAt: string };
const $ = (n: number) => "$" + n.toLocaleString("es-AR");

// Gastos, retiros e ingresos de la caja abierta, con el total y la opcion de anular uno mal cargado.
export default function MovimientosTurno({ lista, onCambio }: { lista: Movimiento[]; onCambio: () => Promise<void> }) {
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [error, setError] = useState("");
  if (lista.length === 0) return null;
  const suma = (t: string) => lista.filter((m) => m.type === t).reduce((a, m) => a + m.amount, 0);
  const totales = (["GASTO", "RETIRO", "INGRESO"] as const).map((t) => ({ t, n: suma(t) })).filter((x) => x.n > 0);
  const nombres: Record<string, string> = { GASTO: "Gastos", RETIRO: "Retiros", INGRESO: "Ingresos" };

  const anular = async (id: string) => {
    setAnulando(true);
    setError("");
    try {
      const res = await fetch("/api/admin/pos/cash-register/movement", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      const data = await res.json();
      if (!res.ok) setError(data.error || "No se pudo anular");
      else { await onCambio(); setConfirmar(null); }
    } catch {
      setError("Error de conexión");
    }
    setAnulando(false);
  };

  return (
    <div style={{ marginTop: "20px", paddingTop: "16px", borderTop: "1px solid #E8E8E8" }}>
      <p style={{ fontSize: "14px", fontWeight: 700 }}>En este turno</p>
      {totales.length > 0 && <p style={{ fontSize: "13px", color: "#525252", marginBottom: "4px" }}>{totales.map((x) => nombres[x.t] + " " + $(x.n)).join(" · ")}</p>}
      {error && <p style={{ fontSize: "13px", color: "#DC2626", marginTop: "6px" }}>{error}</p>}
      {[...lista].reverse().map((m) => (
        <div key={m.id} style={{ padding: "10px 0", borderTop: "1px solid #F4F4F4", fontSize: "13px", color: m.amount ? "#0A0A0A" : "#A3A3A3" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
            <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><b>{CASH_MOVEMENT_LABELS[m.type] || m.type}</b> · {m.note}</span>
            {m.amount > 0 && <b style={{ whiteSpace: "nowrap" }}>{m.type === "INGRESO" ? "+" : "-"}{$(m.amount)}</b>}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", color: "#737373", fontSize: "12px" }}>
            <span>{new Date(m.createdAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Argentina/Buenos_Aires" })}{m.createdByName ? " · " + m.createdByName.split(" ")[0] : ""}</span>
            {m.amount > 0 && (confirmar === m.id ? (
              <span style={{ display: "flex", gap: "14px" }}>
                <button type="button" disabled={anulando} onClick={() => setConfirmar(null)} style={{ background: "none", border: "none", padding: "8px 0", cursor: "pointer", fontSize: "13px" }}>No</button>
                <button type="button" disabled={anulando} onClick={() => anular(m.id)} style={{ background: "none", border: "none", padding: "8px 0", cursor: "pointer", fontSize: "13px", fontWeight: 700, color: "#DC2626" }}>{anulando ? "Anulando…" : "Sí, anular"}</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmar(m.id)} style={{ background: "none", border: "none", padding: "8px 0", cursor: "pointer", fontSize: "13px", textDecoration: "underline", color: "#0A0A0A" }}>Anular</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
