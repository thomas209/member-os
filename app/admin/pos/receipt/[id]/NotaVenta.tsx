"use client";
import { useState } from "react";

// Nota interna de la venta. Va fuera del ticket: no se imprime ni la ve el cliente.
export default function NotaVenta({ orderId, inicial }: { orderId: string; inicial: string }) {
  const [guardada, setGuardada] = useState(inicial);
  const [texto, setTexto] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const cambio = texto.trim() !== guardada;

  const guardar = async () => {
    setGuardando(true);
    setError("");
    try {
      const res = await fetch("/api/admin/pos/order/" + orderId + "/nota", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nota: texto }),
      });
      const data = await res.json();
      if (res.ok) { setGuardada(data.notes || ""); setTexto(data.notes || ""); }
      else setError(data.error || "No se pudo guardar la nota");
    } catch {
      setError("Error de conexión");
    }
    setGuardando(false);
  };

  return (
    <div style={{ backgroundColor: "white", border: "1px solid #E8E8E8", padding: "12px" }}>
      <label htmlFor="nota" style={{ fontSize: "12px", color: "#737373" }}>Nota interna (no la ve el cliente)</label>
      <textarea id="nota" value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} maxLength={500} placeholder="Escribí una nota"
        style={{ display: "block", width: "100%", marginTop: "6px", padding: "10px", fontSize: "16px", fontFamily: "inherit", border: "1px solid #E8E8E8", boxSizing: "border-box", resize: "vertical" }} />
      {error && <p style={{ fontSize: "12px", color: "#DC2626", marginTop: "6px" }}>{error}</p>}
      {cambio && (
        <button onClick={guardar} disabled={guardando}
          style={{ width: "100%", minHeight: "44px", marginTop: "8px", fontSize: "13px", fontWeight: 600, backgroundColor: "#0A0A0A", color: "white", border: "none", cursor: "pointer", opacity: guardando ? 0.6 : 1 }}>
          {guardando ? "Guardando…" : "Guardar nota"}
        </button>
      )}
    </div>
  );
}
