"use client";
import { useState } from "react";
import { usdTxt } from "@/lib/payment-split";

// Resumen de un cierre de caja, para ver, imprimir o mandar por WhatsApp.
// Lo usan la pantalla de cierre (recien cerrada) y el detalle de cada cierre viejo.

export type Tipo = "DEBITO" | "CREDITO_1" | "CREDITO_3";
export const TIPOS: { k: Tipo; label: string }[] = [
  { k: "DEBITO", label: "Débito" },
  { k: "CREDITO_1", label: "Crédito 1 pago" },
  { k: "CREDITO_3", label: "Crédito 3 cuotas" },
];

export type DatosCierre = {
  excelId?: string; // id de la caja, si el usuario puede descargar el Excel (las vendedoras no)
  closedAt: string | Date;
  closedByName?: string | null;
  orderCount: number;
  totals: { EFECTIVO: number; TARJETA: number; TRANSFERENCIA: number; DOLARES?: number };
  usd?: number; // billetes de dolar cobrados (DOLARES es su valor en pesos)
  tarjetaPorTipo?: Partial<Record<Tipo | "SIN_TIPO", number>>;
  posnet?: Partial<Record<Tipo, number>>;
  transferenciasPendientes?: { orderNumber: number; monto: number }[];
  openingAmount?: number;
  mov?: { retiros: number; gastos: number; ingresos: number };
  expectedCash: number;
  counted: number;
  difference: number;
  motivo?: string | null;
  fondo?: number | null;
  aRetirar?: number | null;
  billetes?: Record<string, number>;
  anulaciones?: { orderNumber: number; monto: number; motivo: string; por?: string; fecha: string }[];
};

export const $ = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("es-AR");
// Todo lo vendido, sumando todos los medios (los dolares, a su valor en pesos).
export const totalVendido = (t: DatosCierre["totals"]) => t.EFECTIVO + t.TARJETA + t.TRANSFERENCIA + (t.DOLARES || 0);
export const hora = (d: string | Date) => new Date(d).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });

export const box: React.CSSProperties = { border: "1px solid #E8E8E8", borderRadius: "10px", padding: "14px", marginBottom: "14px" };
export const titulo: React.CSSProperties = { fontSize: "11px", fontWeight: 700, color: "#737373", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "10px" };
export const fila: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: "8px", fontSize: "13px", marginBottom: "4px" };
export const input: React.CSSProperties = { width: "100%", padding: "11px 12px", fontSize: "15px", border: "1px solid #E8E8E8", borderRadius: "8px", boxSizing: "border-box" };

// Arma el resumen del cierre como imagen (PNG) para mandarlo por WhatsApp.
// Se dibuja directo en un canvas: nitido y sin librerias extra.
function imagenCierre(r: DatosCierre): Promise<Blob | null> {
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
      const ok = pos[k] === undefined ? "" : Math.abs(pos[k]! - sist) < 1 ? "  ✓ posnet" : "  ⚠ posnet " + $(pos[k]!);
      ls.push({ t: "   · " + label, v: $(sist) + ok, tipo: pos[k] !== undefined && Math.abs(pos[k]! - sist) >= 1 ? "mal" : "nota" });
    }
  }
  ls.push({ t: "Transferencia", v: $(r.totals.TRANSFERENCIA), tipo: "fila" });
  if (r.transferenciasPendientes?.length) ls.push({ t: "⚠ Sin verificar: " + r.transferenciasPendientes.map((x) => "#" + x.orderNumber + " " + $(x.monto)).join(", "), tipo: "mal" });
  if (r.usd) ls.push({ t: "Dólares (" + usdTxt(r.usd) + ")", v: $(r.totals.DOLARES || 0), tipo: "fila" });
  ls.push({ t: "Total vendido", v: $(totalVendido(r.totals)), tipo: "fuerte" });
  ls.push({ t: "", tipo: "esp" });
  ls.push({ t: "EFECTIVO", tipo: "seccion" });
  if ((r.openingAmount || 0) > 0) ls.push({ t: "Monto inicial", v: $(r.openingAmount!), tipo: "fila" });
  if ((r.mov?.ingresos || 0) > 0) ls.push({ t: "Ingresos", v: "+" + $(r.mov!.ingresos), tipo: "fila" });
  if ((r.mov?.retiros || 0) + (r.mov?.gastos || 0) > 0) ls.push({ t: "Retiros y gastos", v: "-" + $(r.mov!.retiros + r.mov!.gastos), tipo: "fila" });
  ls.push({ t: "Esperado", v: $(r.expectedCash), tipo: "fila" });
  ls.push({ t: "Contado", v: $(r.counted), tipo: "fila" });
  const okDif = Math.abs(r.difference) < 1;
  ls.push({ t: "Diferencia", v: okDif ? "✓ $0" : (r.difference > 0 ? "+" : "") + $(r.difference), tipo: okDif ? "ok" : "mal" });
  if (r.motivo) ls.push({ t: "Motivo: " + r.motivo, tipo: "nota" });
  if (r.fondo !== null && r.fondo !== undefined) {
    ls.push({ t: "Fondo para mañana", v: $(r.fondo), tipo: "fila" });
    ls.push({ t: "A retirar", v: $(r.aRetirar ?? 0), tipo: "fuerte" });
  }
  if (r.usd) ls.push({ t: "Además, en dólares billete", v: usdTxt(r.usd), tipo: "fuerte" });
  for (const x of r.anulaciones || []) ls.push({ t: "Anulada después del cierre: #" + x.orderNumber + " " + $(x.monto), tipo: "nota" });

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

const wsp: React.CSSProperties = { padding: "14px 8px", fontSize: "14px", fontWeight: 700, backgroundColor: "#25D366", color: "#0A0A0A", border: "none", borderRadius: "8px", cursor: "pointer" };

// onDone: boton "Listo" de la pantalla de cierre. En el detalle de un cierre viejo no va.
export default function ResumenCierre({ r, onDone }: { r: DatosCierre; onDone?: () => void }) {
  const [compartirMsg, setCompartirMsg] = useState("");
  const pos = r.posnet || {};

  // Manda un archivo: en el celu abre el menu para elegir WhatsApp y el contacto; en la compu
  // (si no se puede compartir) lo descarga para adjuntarlo.
  // "tocar": el navegador pide un toque recien hecho y la preparacion tardo mas que eso.
  const mandar = async (file: File, que: string): Promise<"ok" | "tocar"> => {
    const nav = navigator as any;
    if (nav.canShare && nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: "Cierre de caja" });
        return "ok";
      } catch (e: any) {
        if (e?.name === "AbortError") return "ok"; // cerro el menu sin elegir
        if (e?.name === "NotAllowedError") return "tocar";
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url; a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setCompartirMsg("Se descargó " + que + ": en WhatsApp, tocá el clip y adjuntalo.");
    return "ok";
  };

  const mandarImagen = async () => {
    setCompartirMsg("");
    const blob = await imagenCierre(r);
    if (!blob) return setCompartirMsg("No se pudo armar la imagen");
    await mandar(new File([blob], "cierre-caja-" + new Date(r.closedAt).toISOString().slice(0, 10) + ".png", { type: "image/png" }), "la imagen");
  };

  // El Excel baja las fotos y puede tardar unos segundos: queda guardado para el segundo toque.
  const [excel, setExcel] = useState<File | null>(null);
  const [preparando, setPreparando] = useState(false);
  const mandarExcel = async () => {
    setCompartirMsg("");
    let file = excel;
    if (!file) {
      setPreparando(true);
      try {
        const res = await fetch("/api/admin/reportes/caja?id=" + r.excelId);
        const tipo = res.headers.get("content-type") || "";
        if (!res.ok || !tipo.includes("spreadsheetml")) throw new Error();
        const nombre = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || "cierre-caja.xlsx";
        file = new File([await res.blob()], nombre, { type: tipo });
      } catch {
        setPreparando(false);
        return setCompartirMsg("No se pudo armar el Excel. Probá de nuevo.");
      }
      setPreparando(false);
    }
    setExcel((await mandar(file, "el Excel")) === "tocar" ? file : null);
  };

  return (
    <div className="cierre-print">
      <h2 style={{ fontSize: "18px", fontWeight: 700, marginBottom: "2px" }}>{onDone ? "Caja cerrada" : "Cierre de caja"}</h2>
      <p style={{ fontSize: "12px", color: "#737373", marginBottom: "14px" }}>
        {new Date(r.closedAt).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" })} · {hora(r.closedAt)}{r.closedByName ? " · cerró " + r.closedByName : ""}
      </p>

      <div style={box}>
        <p style={titulo}>Ventas ({r.orderCount})</p>
        <div style={fila}><span>Efectivo</span><b>{$(r.totals.EFECTIVO)}</b></div>
        <div style={fila}><span>Tarjeta</span><b>{$(r.totals.TARJETA)}</b></div>
        {TIPOS.map(({ k, label }) => (r.tarjetaPorTipo?.[k] || 0) > 0 || pos[k] !== undefined ? (
          <div key={k} style={{ ...fila, paddingLeft: "12px", color: "#525252" }}>
            <span>· {label}</span>
            <span>{$(r.tarjetaPorTipo?.[k] || 0)}{pos[k] !== undefined && (Math.abs(pos[k]! - (r.tarjetaPorTipo?.[k] || 0)) < 1 ? " ✓ posnet" : " ⚠ posnet " + $(pos[k]!))}</span>
          </div>
        ) : null)}
        <div style={fila}><span>Transferencia</span><b>{$(r.totals.TRANSFERENCIA)}</b></div>
        {!!r.usd && <div style={fila}><span>Dólares ({usdTxt(r.usd)})</span><b>{$(r.totals.DOLARES || 0)}</b></div>}
        {(r.transferenciasPendientes?.length || 0) > 0 && (
          <p style={{ fontSize: "12px", color: "#B91C1C", margin: "4px 0 0 12px" }}>
            ⚠ Sin verificar: {r.transferenciasPendientes!.map((t) => "#" + t.orderNumber + " " + $(t.monto)).join(", ")}
          </p>
        )}
        <div style={{ ...fila, fontSize: "16px", paddingTop: "8px", borderTop: "1px solid #E8E8E8", marginTop: "8px", marginBottom: 0 }}><b>Total vendido</b><b>{$(totalVendido(r.totals))}</b></div>
      </div>

      <div style={box}>
        <p style={titulo}>Efectivo</p>
        {(r.openingAmount || 0) > 0 && <div style={fila}><span>Monto inicial</span><span>{$(r.openingAmount!)}</span></div>}
        <div style={fila}><span>Ventas en efectivo</span><span>{$(r.totals.EFECTIVO)}</span></div>
        {(r.mov?.ingresos || 0) > 0 && <div style={fila}><span>Ingresos</span><span>+{$(r.mov!.ingresos)}</span></div>}
        {(r.mov?.retiros || 0) + (r.mov?.gastos || 0) > 0 && <div style={fila}><span>Retiros y gastos</span><span>-{$(r.mov!.retiros + r.mov!.gastos)}</span></div>}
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
            <div style={fila}><span>A retirar</span><b>{$(r.aRetirar ?? 0)}</b></div>
          </>
        )}
        {!!r.usd && <div style={{ ...fila, marginTop: "8px" }}><span>Además, en dólares billete</span><b>{usdTxt(r.usd)}</b></div>}
      </div>

      {r.billetes && Object.keys(r.billetes).length > 0 && (
        <p style={{ fontSize: "12px", color: "#525252", marginBottom: "14px" }}>
          Billetes: {Object.entries(r.billetes).sort((a, b) => (Number(b[0]) || 0) - (Number(a[0]) || 0)).map(([k, n]) => (k === "otros" ? "otros " + $(n) : n + " × " + $(Number(k)))).join(" · ")}
        </p>
      )}
      {r.anulaciones && r.anulaciones.length > 0 && (
        <div style={box}>
          <p style={titulo}>Anuladas después del cierre</p>
          {r.anulaciones.map((x) => (
            <div key={x.orderNumber} style={{ marginBottom: "6px" }}>
              <div style={fila}><span>Venta #{x.orderNumber}</span><span>{$(x.monto)}</span></div>
              <p style={{ fontSize: "12px", color: "#525252" }}>{x.motivo}{x.por ? " · " + x.por : ""}</p>
            </div>
          ))}
        </div>
      )}

      <div className="no-print" style={{ marginBottom: "8px" }}>
        <p style={{ fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>Mandar por WhatsApp</p>
        <div style={{ display: "flex", gap: "8px" }}>
          <button onClick={mandarImagen} style={{ ...wsp, flex: 1 }}>Imagen</button>
          {r.excelId && (
            <button onClick={mandarExcel} disabled={preparando} style={{ ...wsp, flex: 2, opacity: preparando ? 0.7 : 1 }}>
              {preparando ? "Armando el Excel…" : excel ? "Listo, tocá para mandar" : "Excel con fotos"}
            </button>
          )}
        </div>
      </div>
      {compartirMsg && <p className="no-print" style={{ fontSize: "12px", color: "#525252", marginBottom: "8px" }}>{compartirMsg}</p>}
      {r.excelId && (
        <a className="no-print" href={"/api/admin/reportes/caja?id=" + r.excelId}
          style={{ display: "block", textAlign: "center", padding: "14px", fontSize: "14px", fontWeight: 600, backgroundColor: "white", color: "#0A0A0A", border: "1px solid #0A0A0A", borderRadius: "8px", textDecoration: "none", marginBottom: "8px" }}>
          Descargar Excel
        </a>
      )}
      <div className="no-print" style={{ display: "flex", gap: "8px" }}>
        <button onClick={() => window.print()} style={{ flex: 1, padding: "14px", fontSize: "14px", fontWeight: 600, backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}>🖨 Imprimir</button>
        {onDone && <button onClick={onDone} style={{ flex: 2, padding: "14px", fontSize: "14px", fontWeight: 700, backgroundColor: "#0A0A0A", color: "white", border: "none", borderRadius: "8px", cursor: "pointer" }}>Listo</button>}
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
