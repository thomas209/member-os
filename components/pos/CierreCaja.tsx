"use client";
import { useEffect, useState } from "react";

// Cierre de caja prolijo, en pasos:
// 1) resumen de ventas  2) efectivo contado (+ motivo si no cuadra)
// 3) tarjeta vs cierre del posnet  4) transferencias para tildar
// 5) fondo para mañana (el resto se retira)  -> resumen para imprimir.

type Tipo = "DEBITO" | "CREDITO_1" | "CREDITO_3";
const TIPOS: { k: Tipo; label: string }[] = [
  { k: "DEBITO", label: "Débito" },
  { k: "CREDITO_1", label: "Crédito 1 pago" },
  { k: "CREDITO_3", label: "Crédito 3 cuotas" },
];
type Datos = {
  totals: { EFECTIVO: number; TARJETA: number; TRANSFERENCIA: number };
  orderCount: number;
  expectedCash: number;
  movementsNet?: { retiros: number; gastos: number; ingresos: number };
  tarjetaPorTipo?: Record<Tipo | "SIN_TIPO", number>;
  transferencias?: { id: string; orderNumber: number; hora: string; monto: number; cliente: string }[];
  session?: { openingAmount: number; openedByName: string; openedAt: string };
};

const $ = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("es-AR");
const hora = (d: string | Date) => new Date(d).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });

const box: React.CSSProperties = { border: "1px solid #E8E8E8", borderRadius: "10px", padding: "14px", marginBottom: "14px" };
const titulo: React.CSSProperties = { fontSize: "11px", fontWeight: 700, color: "#737373", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "10px" };
const fila: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: "8px", fontSize: "13px", marginBottom: "4px" };
const input: React.CSSProperties = { width: "100%", padding: "11px 12px", fontSize: "15px", border: "1px solid #E8E8E8", borderRadius: "8px", boxSizing: "border-box" };

// Arma el resumen del cierre como imagen (PNG) para mandarlo por WhatsApp.
// Se dibuja directo en un canvas: nitido y sin librerias extra.
function imagenCierre(r: any): Promise<Blob | null> {
  type L = { t: string; v?: string; tipo?: "titulo" | "sub" | "seccion" | "fila" | "fuerte" | "nota" | "ok" | "mal" | "esp" };
  const pos = r.posnet || {};
  const ls: L[] = [];
  ls.push({ t: "Cierre de caja · Member Club", tipo: "titulo" });
  ls.push({ t: new Date(r.closedAt).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" }) + " · " + hora(r.closedAt) + (r.closedByName ? " · cerró " + r.closedByName : ""), tipo: "sub" });
  ls.push({ t: "", tipo: "esp" });
  ls.push({ t: "VENTAS (" + r.orderCount + ")", tipo: "seccion" });
  ls.push({ t: "Efectivo", v: $(r.totals.EFECTIVO), tipo: "fila" });
  ls.push({ t: "Tarjeta", v: $(r.totals.TARJETA), tipo: "fila" });
  for (const { k, label } of TIPOS) {
    const sist = r.tarjetaPorTipo?.[k] || 0;
    if (sist > 0 || pos[k] !== undefined) {
      const ok = pos[k] === undefined ? "" : Math.abs(pos[k] - sist) < 1 ? "  ✓ posnet" : "  ⚠ posnet " + $(pos[k]);
      ls.push({ t: "   · " + label, v: $(sist) + ok, tipo: pos[k] !== undefined && Math.abs(pos[k] - sist) >= 1 ? "mal" : "nota" });
    }
  }
  ls.push({ t: "Transferencia", v: $(r.totals.TRANSFERENCIA), tipo: "fila" });
  if (r.transferenciasPendientes?.length) ls.push({ t: "⚠ Sin verificar: " + r.transferenciasPendientes.map((x: any) => "#" + x.orderNumber + " " + $(x.monto)).join(", "), tipo: "mal" });
  ls.push({ t: "Total vendido", v: $(r.totals.EFECTIVO + r.totals.TARJETA + r.totals.TRANSFERENCIA), tipo: "fuerte" });
  ls.push({ t: "", tipo: "esp" });
  ls.push({ t: "EFECTIVO", tipo: "seccion" });
  if ((r.mov?.retiros || 0) + (r.mov?.gastos || 0) > 0) ls.push({ t: "Retiros y gastos", v: "-" + $(r.mov.retiros + r.mov.gastos), tipo: "fila" });
  ls.push({ t: "Esperado", v: $(r.expectedCash), tipo: "fila" });
  ls.push({ t: "Contado", v: $(r.counted), tipo: "fila" });
  const okDif = Math.abs(r.difference) < 1;
  ls.push({ t: "Diferencia", v: okDif ? "✓ $0" : (r.difference > 0 ? "+" : "") + $(r.difference), tipo: okDif ? "ok" : "mal" });
  if (r.motivo) ls.push({ t: "Motivo: " + r.motivo, tipo: "nota" });
  if (r.fondo !== null && r.fondo !== undefined) {
    ls.push({ t: "Fondo para mañana", v: $(r.fondo), tipo: "fila" });
    ls.push({ t: "A retirar", v: $(r.aRetirar), tipo: "fuerte" });
  }

  const W = 1080, P = 64, ALTO: Record<string, number> = { titulo: 70, sub: 44, seccion: 56, fila: 52, fuerte: 60, nota: 46, ok: 60, mal: 52, esp: 20 };
  const H = P * 2 + ls.reduce((a, l) => a + ALTO[l.tipo || "fila"], 0);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  if (!g) return Promise.resolve(null);
  g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, W, H);
  const fuente = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
  let y = P;
  for (const l of ls) {
    const tipo = l.tipo || "fila";
    const h = ALTO[tipo];
    if (tipo === "esp") { y += h; continue; }
    const base = y + h * 0.68;
    if (tipo === "titulo") { g.font = "700 46px " + fuente; g.fillStyle = "#0A0A0A"; g.fillText(l.t, P, base); }
    else if (tipo === "sub") { g.font = "400 28px " + fuente; g.fillStyle = "#737373"; g.fillText(l.t, P, base); }
    else if (tipo === "seccion") {
      g.fillStyle = "#E8E8E8"; g.fillRect(P, y + 6, W - 2 * P, 2);
      g.font = "700 24px " + fuente; g.fillStyle = "#737373"; g.fillText(l.t, P, base + 6);
    } else {
      const grande = tipo === "fuerte" || tipo === "ok";
      g.font = (grande ? "700 36px " : tipo === "nota" || tipo === "mal" ? "400 28px " : "400 32px ") + fuente;
      g.fillStyle = tipo === "mal" ? "#B91C1C" : tipo === "ok" ? "#15803D" : tipo === "nota" ? "#525252" : "#0A0A0A";
      g.fillText(l.t, P, base, l.v ? W - 2 * P - 380 : W - 2 * P);
      if (l.v) {
        g.font = (grande ? "700 36px " : "600 32px ") + fuente;
        if (tipo === "nota" || tipo === "mal") g.font = "600 28px " + fuente;
        const ancho = g.measureText(l.v).width;
        g.fillText(l.v, W - P - Math.min(ancho, 520), base, 520);
      }
    }
    y += h;
  }
  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

export default function CierreCaja({ sessionId, onCancel, onDone }: { sessionId: string; onCancel: () => void; onDone: () => void }) {
  const [d, setD] = useState<Datos | null>(null);
  const [contado, setContado] = useState("");
  const [motivo, setMotivo] = useState("");
  const [posnet, setPosnet] = useState<Record<Tipo, string>>({ DEBITO: "", CREDITO_1: "", CREDITO_3: "" });
  const [tildadas, setTildadas] = useState<Set<string>>(new Set());
  const [fondo, setFondo] = useState("");
  const [error, setError] = useState("");
  const [cerrando, setCerrando] = useState(false);
  const [resultado, setResultado] = useState<any>(null);
  const [compartirMsg, setCompartirMsg] = useState("");

  // Compartir la imagen del cierre: en el celu abre el menu para elegir WhatsApp;
  // en la compu (si no se puede compartir archivos) la descarga para adjuntarla.
  const compartir = async () => {
    setCompartirMsg("");
    const blob = await imagenCierre(resultado);
    if (!blob) return setCompartirMsg("No se pudo armar la imagen");
    const nombre = "cierre-caja-" + new Date(resultado.closedAt).toISOString().slice(0, 10) + ".png";
    const file = new File([blob], nombre, { type: "image/png" });
    const nav = navigator as any;
    try {
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: "Cierre de caja", text: "Cierre de caja Member Club" });
        return;
      }
    } catch (e: any) {
      if (e?.name === "AbortError") return; // cerro el menu sin elegir
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setCompartirMsg("Se descargó la imagen: adjuntala en WhatsApp.");
  };

  useEffect(() => {
    fetch("/api/admin/pos/cash-register/current").then((r) => r.json()).then((x) => setD(x)).catch(() => setError("No se pudieron calcular los totales"));
  }, []);

  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const contadoN = num(contado);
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
  if (resultado) {
    const r = resultado;
    const pos = r.posnet || {};
    return (
      <div className="cierre-print">
        <h2 style={{ fontSize: "18px", fontWeight: 700, marginBottom: "2px" }}>Caja cerrada</h2>
        <p style={{ fontSize: "12px", color: "#737373", marginBottom: "14px" }}>
          {new Date(r.closedAt).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" })} · {hora(r.closedAt)}{r.closedByName ? " · cerró " + r.closedByName : ""}
        </p>

        <div style={box}>
          <p style={titulo}>Ventas ({r.orderCount})</p>
          <div style={fila}><span>Efectivo</span><b>{$(r.totals.EFECTIVO)}</b></div>
          <div style={fila}><span>Tarjeta</span><b>{$(r.totals.TARJETA)}</b></div>
          {TIPOS.map(({ k, label }) => r.tarjetaPorTipo?.[k] > 0 || pos[k] !== undefined ? (
            <div key={k} style={{ ...fila, paddingLeft: "12px", color: "#525252" }}>
              <span>· {label}</span>
              <span>{$(r.tarjetaPorTipo?.[k] || 0)}{pos[k] !== undefined && (Math.abs(pos[k] - (r.tarjetaPorTipo?.[k] || 0)) < 1 ? " ✓ posnet" : " ⚠ posnet " + $(pos[k]))}</span>
            </div>
          ) : null)}
          <div style={fila}><span>Transferencia</span><b>{$(r.totals.TRANSFERENCIA)}</b></div>
          {r.transferenciasPendientes?.length > 0 && (
            <p style={{ fontSize: "12px", color: "#B91C1C", margin: "4px 0 0 12px" }}>
              ⚠ Sin verificar: {r.transferenciasPendientes.map((t: any) => "#" + t.orderNumber + " " + $(t.monto)).join(", ")}
            </p>
          )}
        </div>

        <div style={box}>
          <p style={titulo}>Efectivo</p>
          {(r.mov?.retiros || 0) + (r.mov?.gastos || 0) > 0 && <div style={fila}><span>Retiros y gastos</span><span>-{$(r.mov.retiros + r.mov.gastos)}</span></div>}
          <div style={fila}><span>Esperado</span><b>{$(r.expectedCash)}</b></div>
          <div style={fila}><span>Contado</span><b>{$(r.counted)}</b></div>
          <div style={{ ...fila, fontSize: "15px", paddingTop: "6px", borderTop: "1px solid #E8E8E8", marginTop: "6px" }}>
            <b>Diferencia</b>
            <b style={{ color: Math.abs(r.difference) < 1 ? "#16A34A" : "#DC2626" }}>{Math.abs(r.difference) < 1 ? "✓ $0" : (r.difference > 0 ? "+" : "") + $(r.difference)}</b>
          </div>
          {r.motivo && <p style={{ fontSize: "12px", color: "#525252", marginTop: "4px" }}>Motivo: {r.motivo}</p>}
          {r.fondo !== null && r.fondo !== undefined && (
            <>
              <div style={{ ...fila, marginTop: "8px" }}><span>Queda de fondo para mañana</span><b>{$(r.fondo)}</b></div>
              <div style={fila}><span>A retirar</span><b>{$(r.aRetirar)}</b></div>
            </>
          )}
        </div>

        <button className="no-print" onClick={compartir}
          style={{ width: "100%", padding: "14px", fontSize: "14px", fontWeight: 700, backgroundColor: "#25D366", color: "white", border: "none", borderRadius: "8px", cursor: "pointer", marginBottom: "8px" }}>
          Mandar por WhatsApp (imagen)
        </button>
        {compartirMsg && <p className="no-print" style={{ fontSize: "12px", color: "#525252", marginBottom: "8px" }}>{compartirMsg}</p>}
        <div className="no-print" style={{ display: "flex", gap: "8px" }}>
          <button onClick={() => window.print()} style={{ flex: 1, padding: "14px", fontSize: "14px", fontWeight: 600, backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}>🖨 Imprimir</button>
          <button onClick={onDone} style={{ flex: 2, padding: "14px", fontSize: "14px", fontWeight: 700, backgroundColor: "#0A0A0A", color: "white", border: "none", borderRadius: "8px", cursor: "pointer" }}>Listo</button>
        </div>
        <style>{`
          @media print {
            body * { visibility: hidden !important; }
            .cierre-print, .cierre-print * { visibility: visible !important; }
            .cierre-print { position: absolute; top: 0; left: 0; width: 100%; padding: 16px; }
            .no-print { display: none !important; }
          }
        `}</style>
      </div>
    );
  }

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
            {d.movementsNet && d.movementsNet.retiros + d.movementsNet.gastos > 0 && (
              <div style={{ ...fila, color: "#DC2626" }}><span>Retiros y gastos</span><span>-{$(d.movementsNet.retiros + d.movementsNet.gastos)}</span></div>
            )}
            {d.movementsNet && d.movementsNet.ingresos > 0 && (
              <div style={fila}><span>Ingresos de efectivo</span><span>+{$(d.movementsNet.ingresos)}</span></div>
            )}
            <div style={{ ...fila, fontWeight: 700, paddingTop: "6px", borderTop: "1px solid #E8E8E8", marginTop: "6px" }}>
              <span>Efectivo esperado</span><span>{$(d.expectedCash)}</span>
            </div>
          </div>

          {/* 2. Efectivo contado */}
          <div style={box}>
            <p style={titulo}>2 · Efectivo contado en la caja</p>
            <input type="number" inputMode="decimal" value={contado} onChange={(e) => setContado(e.target.value)} placeholder="$" style={{ ...input, fontSize: "18px", fontWeight: 700 }} />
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
