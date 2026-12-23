"use client";
import { useEffect, useState } from "react";

// Cierre de caja prolijo, en pasos:
// 1) resumen de ventas  2) efectivo contado (+ motivo si no cuadra)
// 3) tarjeta vs cierre del posnet  4) transferencias para tildar
// 5) fondo para mañana (el resto se retira)  -> resumen para imprimir.

import { BILLETES } from "@/lib/billetes";
import { usdTxt } from "@/lib/payment-split";
import ResumenCierre, { TIPOS, totalVendido, $, hora, box, titulo, fila, input, type Tipo } from "@/components/pos/ResumenCierre";

type Datos = {
  totals: { EFECTIVO: number; TARJETA: number; TRANSFERENCIA: number; DOLARES?: number };
  usd?: number;
  orderCount: number;
  expectedCash: number;
  movementsNet?: { retiros: number; gastos: number; ingresos: number };
  tarjetaPorTipo?: Record<Tipo | "SIN_TIPO", number>;
  transferencias?: { id: string; orderNumber: number; hora: string; monto: number; cliente: string }[];
  session?: { openingAmount: number; openedByName: string; openedAt: string };
};

export default function CierreCaja({ sessionId, onCancel, onDone }: { sessionId: string; onCancel: () => void; onDone: () => void }) {
  const [d, setD] = useState<Datos | null>(null);
  const [contado, setContado] = useState("");
  // Contador de billetes (opcional): cantidad de cada uno y "otros" en pesos. Suma solo en "contado".
  const [contarBilletes, setContarBilletes] = useState(false);
  const [billetes, setBilletes] = useState<Record<string, string>>({});
  const [motivo, setMotivo] = useState("");
  const [posnet, setPosnet] = useState<Record<Tipo, string>>({ DEBITO: "", CREDITO_1: "", CREDITO_3: "" });
  const [tildadas, setTildadas] = useState<Set<string>>(new Set());
  const [fondo, setFondo] = useState("");
  const [error, setError] = useState("");
  const [cerrando, setCerrando] = useState(false);
  const [resultado, setResultado] = useState<any>(null);

  useEffect(() => {
    fetch("/api/admin/pos/cash-register/current").then((r) => r.json()).then((x) => setD(x)).catch(() => setError("No se pudieron calcular los totales"));
  }, []);

  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const contadoN = num(contado);
  const cargarBillete = (k: string, v: string) => {
    const limpio = v.replace(/\D/g, "");
    const n = { ...billetes, [k]: limpio };
    setBilletes(n);
    const hay = Object.values(n).some((x) => x !== "");
    setContado(hay ? String(BILLETES.reduce((a, b) => a + b * (Number(n[b]) || 0), Number(n.otros) || 0)) : "");
  };
  const diferencia = d && contadoN !== null && Number.isFinite(contadoN) ? Math.round((contadoN - d.expectedCash) * 100) / 100 : null;
  const hayDiferencia = diferencia !== null && Math.abs(diferencia) >= 1;
  const fondoN = num(fondo);
  const aRetirar = contadoN !== null && fondoN !== null && Number.isFinite(fondoN) ? Math.max(0, contadoN - Math.min(fondoN, contadoN)) : null;
  const tpt = d?.tarjetaPorTipo;
  const transfers = d?.transferencias || [];

  const cerrar = async () => {
    setError("");
    if (contadoN === null || !Number.isFinite(contadoN) || contadoN < 0) return setError("Poné el efectivo contado en la caja");
    if (hayDiferencia && !motivo.trim()) return setError("El efectivo no cuadra: escribí el motivo");
    setCerrando(true);
    try {
      const res = await fetch("/api/admin/pos/cash-register/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          closingAmountCounted: contadoN,
          motivo: motivo.trim(),
          posnet: Object.fromEntries(TIPOS.map(({ k }) => [k, num(posnet[k])])),
          transferenciasOk: [...tildadas],
          fondo: fondoN,
          billetes: contarBilletes ? Object.fromEntries(Object.entries(billetes).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "No se pudo cerrar la caja"); setCerrando(false); return; }
      setResultado(data);
    } catch {
      setError("Error de conexión");
    }
    setCerrando(false);
  };

  // ---------- RESUMEN FINAL (imprimible)
  if (resultado) return <ResumenCierre r={resultado} onDone={onDone} />;

  // ---------- PASOS DEL CIERRE
  return (
    <div>
      <h2 style={{ fontSize: "18px", fontWeight: 700, marginBottom: "14px" }}>Cerrar caja</h2>
      {!d ? (
        <p style={{ fontSize: "13px", color: "#737373", marginBottom: "16px" }}>Calculando totales…</p>
      ) : (
        <>
          {/* 1. Ventas */}
          <div style={{ ...box, backgroundColor: "#F8F8F8" }}>
            <p style={titulo}>1 · Ventas del turno ({d.orderCount})</p>
            <div style={fila}><span>Efectivo</span><b>{$(d.totals.EFECTIVO)}</b></div>
            <div style={fila}><span>Tarjeta</span><b>{$(d.totals.TARJETA)}</b></div>
            <div style={fila}><span>Transferencia</span><b>{$(d.totals.TRANSFERENCIA)}</b></div>
            {!!d.usd && <div style={fila}><span>Dólares ({usdTxt(d.usd)})</span><b>{$(d.totals.DOLARES || 0)}</b></div>}
            <div style={{ ...fila, fontSize: "16px", fontWeight: 700, padding: "8px 0", borderTop: "1px solid #E8E8E8", borderBottom: "1px solid #E8E8E8", margin: "8px 0" }}>
              <span>Total vendido</span><span>{$(totalVendido(d.totals))}</span>
            </div>
            {d.movementsNet && d.movementsNet.retiros + d.movementsNet.gastos > 0 && (
              <div style={{ ...fila, color: "#DC2626" }}><span>Retiros y gastos</span><span>-{$(d.movementsNet.retiros + d.movementsNet.gastos)}</span></div>
            )}
            {d.movementsNet && d.movementsNet.ingresos > 0 && (
              <div style={fila}><span>Ingresos de efectivo</span><span>+{$(d.movementsNet.ingresos)}</span></div>
            )}
            <div style={{ ...fila, fontWeight: 700 }}>
              <span>Efectivo esperado en la caja</span><span>{$(d.expectedCash)}</span>
            </div>
          </div>

          {/* 2. Efectivo contado */}
          <div style={box}>
            <p style={titulo}>2 · Efectivo contado en la caja</p>
            {!!d.usd && <p style={{ fontSize: "13px", marginBottom: "8px" }}>Contá solo los pesos. Aparte tiene que haber <b>{usdTxt(d.usd)}</b> en billetes.</p>}
            <input type="number" inputMode="decimal" value={contado} readOnly={contarBilletes} aria-label="Efectivo contado" onChange={(e) => setContado(e.target.value)} placeholder="$" style={{ ...input, fontSize: "18px", fontWeight: 700, backgroundColor: contarBilletes ? "#F8F8F8" : "white" }} />
            <button type="button" onClick={() => { setContarBilletes(!contarBilletes); setBilletes({}); setContado(""); }}
              style={{ background: "none", border: "none", padding: "8px 0 0", fontSize: "13px", fontWeight: 600, textDecoration: "underline", cursor: "pointer", color: "#0A0A0A" }}>
              {contarBilletes ? "Escribir el total a mano" : "Contar por billetes"}
            </button>
            {contarBilletes && (
              <div style={{ marginTop: "8px" }}>
                {[...BILLETES.map(String), "otros"].map((k) => (
                  <label key={k} style={{ display: "grid", gridTemplateColumns: "1fr 90px 90px", gap: "8px", alignItems: "center", marginBottom: "6px", fontSize: "13px" }}>
                    <span>{k === "otros" ? "Otros (en pesos)" : $(Number(k))}</span>
                    <input inputMode="numeric" value={billetes[k] || ""} onChange={(e) => cargarBillete(k, e.target.value)} placeholder="0" style={{ ...input, fontSize: "16px", padding: "9px 10px", textAlign: "center" }} />
                    <span style={{ textAlign: "right", color: "#737373" }}>{$((k === "otros" ? 1 : Number(k)) * (Number(billetes[k]) || 0))}</span>
                  </label>
                ))}
              </div>
            )}
            {diferencia !== null && (
              <p style={{ fontSize: "14px", fontWeight: 700, marginTop: "8px", color: hayDiferencia ? "#DC2626" : "#16A34A" }}>
                {hayDiferencia ? (diferencia! > 0 ? "Sobran " : "Faltan ") + $(Math.abs(diferencia!)) : "✓ Cuadra"}
              </p>
            )}
            {hayDiferencia && (
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo de la diferencia (obligatorio)" style={{ ...input, marginTop: "8px", borderColor: motivo.trim() ? "#E8E8E8" : "#FCA5A5" }} />
            )}
          </div>

          {/* 3. Tarjeta vs posnet */}
          {d.totals.TARJETA > 0 && tpt && (
            <div style={box}>
              <p style={titulo}>3 · Tarjeta vs cierre del posnet</p>
              <p style={{ fontSize: "12px", color: "#737373", marginBottom: "8px" }}>Cargá lo que dice el cierre de lote del posnet (opcional).</p>
              {TIPOS.map(({ k, label }) => {
                const sist = tpt[k] || 0;
                const p = num(posnet[k]);
                const ok = p !== null && Math.abs(p - sist) < 1;
                return (
                  <div key={k} style={{ display: "grid", gridTemplateColumns: "1fr 110px", gap: "8px", alignItems: "center", marginBottom: "6px" }}>
                    <div style={{ fontSize: "13px" }}>
                      {label}<br /><span style={{ color: "#737373", fontSize: "12px" }}>Sistema: {$(sist)}</span>
                      {p !== null && <span style={{ fontSize: "12px", fontWeight: 700, color: ok ? "#16A34A" : "#DC2626" }}>{ok ? " ✓" : " · dif " + $(p - sist)}</span>}
                    </div>
                    <input type="number" inputMode="decimal" value={posnet[k]} onChange={(e) => setPosnet({ ...posnet, [k]: e.target.value })} placeholder="Posnet" style={{ ...input, fontSize: "14px", padding: "9px 10px" }} />
                  </div>
                );
              })}
              {tpt.SIN_TIPO > 0 && <p style={{ fontSize: "12px", color: "#737373", marginTop: "4px" }}>Ventas con tarjeta sin tipo (de antes): {$(tpt.SIN_TIPO)}</p>}
            </div>
          )}

          {/* 4. Transferencias */}
          {transfers.length > 0 && (
            <div style={box}>
              <p style={titulo}>4 · Transferencias ({tildadas.size}/{transfers.length} verificadas)</p>
              <p style={{ fontSize: "12px", color: "#737373", marginBottom: "8px" }}>Tildá las que ya viste en el banco o Mercado Pago.</p>
              {transfers.map((t) => (
                <label key={t.id} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 0", borderTop: "1px solid #F4F4F4", fontSize: "13px", cursor: "pointer" }}>
                  <input type="checkbox" checked={tildadas.has(t.id)} onChange={() => { const n = new Set(tildadas); n.has(t.id) ? n.delete(t.id) : n.add(t.id); setTildadas(n); }} style={{ width: "20px", height: "20px" }} />
                  <span style={{ flex: 1 }}>#{t.orderNumber} · {hora(t.hora)}{t.cliente ? " · " + t.cliente : ""}</span>
                  <b>{$(t.monto)}</b>
                </label>
              ))}
            </div>
          )}

          {/* 5. Fondo para mañana */}
          <div style={box}>
            <p style={titulo}>{transfers.length > 0 ? "5" : d.totals.TARJETA > 0 ? "4" : "3"} · Fondo para mañana</p>
            <input type="number" inputMode="decimal" value={fondo} onChange={(e) => setFondo(e.target.value)} placeholder="Cuánto queda en la caja para el cambio" style={input} />
            {aRetirar !== null && <p style={{ fontSize: "14px", fontWeight: 700, marginTop: "8px" }}>A retirar: {$(aRetirar)}</p>}
          </div>
        </>
      )}

      {error && <p style={{ color: "#DC2626", fontSize: "13px", marginBottom: "12px" }}>{error}</p>}

      <div style={{ display: "flex", gap: "8px", position: "sticky", bottom: "-24px", backgroundColor: "white", padding: "12px 0 24px", marginBottom: "-24px", borderTop: "1px solid #F4F4F4" }}>
        <button onClick={onCancel} disabled={cerrando} style={{ flex: 1, padding: "12px", fontSize: "13px", fontWeight: 600, backgroundColor: "white", color: "#737373", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}>Volver</button>
        <button onClick={cerrar} disabled={cerrando || !d} style={{ flex: 2, padding: "12px", fontSize: "13px", fontWeight: 700, backgroundColor: "#0A0A0A", color: "white", border: "none", borderRadius: "8px", cursor: "pointer", opacity: cerrando || !d ? 0.6 : 1 }}>
          {cerrando ? "Cerrando…" : "Cerrar caja"}
        </button>
      </div>
    </div>
  );
}
