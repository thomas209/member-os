export const dynamic = "force-dynamic";
import Link from "next/link";
import { rangoMes, resumenMes } from "@/lib/resumenMes";
import { usdTxt } from "@/lib/payment-split";

const $ = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("es-AR");
const card: React.CSSProperties = { backgroundColor: "white", border: "1px solid #E8E8E8", padding: "20px" };
const kicker: React.CSSProperties = { fontSize: "12px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#737373", marginBottom: "12px" };
const fila: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "14px", padding: "6px 0" };
const nav: React.CSSProperties = { display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 14px", fontSize: "13px", fontWeight: 600, border: "1px solid #E8E8E8", backgroundColor: "white", color: "#0A0A0A", textDecoration: "none" };

export default async function ResumenMesPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const { mes } = await searchParams;
  const r = rangoMes(Array.isArray(mes) ? mes[0] : mes);
  const x = await resumenMes(r);
  const maximo = Math.max(1, ...x.dias.map((d) => d.local + d.web));
  const ventasTxt = (n: number) => n + (n === 1 ? " venta" : " ventas");

  return (
    <div className="mes">
      <style>{`
        .mes { padding: 48px; max-width: 1000px; }
        .mes-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
        @media (max-width: 768px) { .mes { padding: 20px 16px; } .mes-grid { grid-template-columns: 1fr; gap: 10px; margin-bottom: 10px; } }
      `}</style>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "20px" }}>
        <h1 style={{ fontSize: "24px", fontWeight: 700, letterSpacing: "-0.02em" }}>{r.nombre.charAt(0).toUpperCase() + r.nombre.slice(1)} {r.anio}</h1>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Link href={"/admin/pos/resumen?mes=" + r.claveAnterior} style={nav} aria-label="Mes anterior">←</Link>
          {r.claveSiguiente && <Link href={"/admin/pos/resumen?mes=" + r.claveSiguiente} style={nav} aria-label="Mes siguiente">→</Link>}
          <a href={"/api/admin/reportes/mes?mes=" + r.clave} style={{ ...nav, backgroundColor: "#0A0A0A", color: "white", borderColor: "#0A0A0A" }}>Descargar para Excel</a>
        </div>
      </div>

      <div className="mes-grid">
        <div style={card}>
          <p style={kicker}>Total vendido</p>
          <p style={{ fontSize: "32px", fontWeight: 700, letterSpacing: "-0.02em" }}>{$(x.total)}</p>
          <p style={{ fontSize: "13px", color: "#525252", marginTop: "4px" }}>
            {ventasTxt(x.ventas)}{x.ventas > 0 ? " · promedio " + $(x.promedio) : ""}
          </p>
          {x.variacion !== null && (
            <p style={{ fontSize: "13px", marginTop: "8px" }}>
              <b>{x.variacion === 0 ? "Igual" : Math.abs(x.variacion) + "% " + (x.variacion > 0 ? "más" : "menos")}</b> que {r.esActual ? "a esta altura de " : "en "}{r.nombreAnterior} ({$(x.anterior)})
            </p>
          )}
        </div>
        <div style={card}>
          <p style={kicker}>Dónde</p>
          <div style={fila}><span>Local <span style={{ color: "#737373" }}>({x.local.ventas})</span></span><b>{$(x.local.total)}</b></div>
          <div style={fila}><span>Web <span style={{ color: "#737373" }}>({x.web.ventas})</span></span><b>{$(x.web.total)}</b></div>
        </div>
        <div style={card}>
          <p style={kicker}>Cómo pagaron</p>
          <div style={fila}><span>Efectivo</span><b>{$(x.porMedio.EFECTIVO)}</b></div>
          <div style={fila}><span>Tarjeta</span><b>{$(x.porMedio.TARJETA)}</b></div>
          <div style={fila}><span>Transferencia</span><b>{$(x.porMedio.TRANSFERENCIA)}</b></div>
          {x.usd > 0 && <div style={fila}><span>Dólares ({usdTxt(x.usd)})</span><b>{$(x.porMedio.DOLARES)}</b></div>}
          <div style={fila}><span>Mercado Pago (web)</span><b>{$(x.porMedio.MERCADOPAGO)}</b></div>
        </div>
        <div style={card}>
          <p style={kicker}>Caja del local</p>
          <div style={fila}><span>Cierres</span><b>{x.cierres}</b></div>
          <div style={fila}><span>Retiros</span><b>{$(x.mov.retiros)}</b></div>
          <div style={fila}><span>Gastos</span><b>{$(x.mov.gastos)}</b></div>
          {x.mov.ingresos > 0 && <div style={fila}><span>Ingresos de efectivo</span><b>{$(x.mov.ingresos)}</b></div>}
          {x.cierresConDiferencia === 0 ? (
            <div style={fila}><span>Diferencias</span><b style={{ color: x.cierres > 0 ? "#16A34A" : "#737373" }}>{x.cierres > 0 ? "✓ $0" : "—"}</b></div>
          ) : (
            <>
              <div style={fila}><span>Faltó</span><b style={{ color: x.faltantes > 0 ? "#DC2626" : "#0A0A0A" }}>{$(x.faltantes)}</b></div>
              <div style={fila}><span>Sobró</span><b>{$(x.sobrantes)}</b></div>
            </>
          )}
        </div>
      </div>

      <div style={card}>
        <p style={kicker}>Día por día</p>
        {x.dias.length === 0 && <p style={{ fontSize: "14px", color: "#737373", padding: "12px 0" }}>No hubo ventas en este mes</p>}
        {x.dias.map((d) => (
          <div key={d.dia} style={{ padding: "10px 0", borderTop: "1px solid #F4F4F4" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "14px" }}>
              <span>
                <b>{new Date(d.fecha).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "numeric", timeZone: "America/Argentina/Buenos_Aires" }).replace("-", "/")}</b>
                <span style={{ color: "#737373" }}> · {ventasTxt(d.ventas)}</span>
              </span>
              <b>{$(d.local + d.web)}</b>
            </div>
            <div style={{ height: "6px", backgroundColor: "#F4F4F4", margin: "8px 0 4px" }}>
              <div style={{ height: "100%", width: ((d.local + d.web) / maximo) * 100 + "%", backgroundColor: "#0A0A0A" }} />
            </div>
            <p style={{ fontSize: "12px", color: "#737373" }}>Local {$(d.local)} · Web {$(d.web)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
