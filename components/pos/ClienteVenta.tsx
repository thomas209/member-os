"use client";
import { useEffect, useState } from "react";

// Cliente de la venta: primero se busca entre los que ya compraron y, si no esta,
// se carga uno nuevo. Asi no se repite la misma persona.
export type ClienteDatos = { id: string | null; name: string; email: string; phone: string };
export const SIN_CLIENTE: ClienteDatos = { id: null, name: "", email: "", phone: "" };
export const mailValido = (m: string) => !m.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.trim());

const input: React.CSSProperties = { width: "100%", padding: "12px", fontSize: "16px", border: "1px solid #E8E8E8", borderRadius: "8px", boxSizing: "border-box" };
const link: React.CSSProperties = { background: "none", border: "none", padding: "10px 0", fontSize: "13px", fontWeight: 600, textDecoration: "underline", cursor: "pointer", color: "#0A0A0A" };

// Busca mientras se escribe; si cambia el texto antes de que llegue la respuesta, la vieja se descarta.
function useBuscar(q: string) {
  const [r, setR] = useState<{ q: string; lista: ClienteDatos[]; error?: boolean } | null>(null);
  const texto = q.trim();
  useEffect(() => {
    if (texto.length < 2) return;
    const corte = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/admin/pos/customers?q=" + encodeURIComponent(texto), { signal: corte.signal })
        .then((x) => (x.ok ? x.json() : Promise.reject()))
        .then((d) => setR({ q: texto, lista: d.customers || [] }))
        .catch(() => { if (!corte.signal.aborted) setR({ q: texto, lista: [], error: true }); });
    }, 250);
    return () => { clearTimeout(t); corte.abort(); };
  }, [texto]);
  return texto.length < 2 ? null : { listo: r?.q === texto, lista: r?.lista || [], error: r?.q === texto && !!r.error };
}

function Lista({ lista, onElegir }: { lista: ClienteDatos[]; onElegir: (c: ClienteDatos) => void }) {
  return (
    <div style={{ border: "1px solid #E8E8E8", borderRadius: "8px", overflow: "hidden", marginTop: "8px" }}>
      {lista.map((c, i) => (
        <button key={(c.id || "") + c.name + c.phone} type="button" onClick={() => onElegir(c)}
          style={{ display: "block", width: "100%", textAlign: "left", padding: "10px 12px", border: "none", borderTop: i ? "1px solid #F4F4F4" : "none", background: "white", cursor: "pointer", color: "#0A0A0A" }}>
          <span style={{ display: "block", fontSize: "14px", fontWeight: 600 }}>{c.name || c.email}</span>
          <span style={{ display: "block", fontSize: "12px", color: "#737373", overflowWrap: "anywhere" }}>{[c.phone, c.email].filter(Boolean).join(" · ") || "Sin teléfono ni mail"}</span>
        </button>
      ))}
    </div>
  );
}

export default function ClienteVenta({ value, onChange }: { value: ClienteDatos; onChange: (c: ClienteDatos) => void }) {
  const [modo, setModo] = useState<"buscar" | "elegido" | "nuevo">("buscar");
  const [q, setQ] = useState("");
  const [campo, setCampo] = useState(""); // lo ultimo escrito en "cliente nuevo", para avisar si ya esta
  const [faltaTel, setFaltaTel] = useState(false);
  const busqueda = useBuscar(modo === "buscar" ? q : "");
  const repetidos = useBuscar(modo === "nuevo" ? campo : "")?.lista || [];

  const elegir = (c: ClienteDatos) => { onChange(c); setFaltaTel(!c.phone); setModo("elegido"); setQ(""); setCampo(""); };
  const quitar = () => { onChange(SIN_CLIENTE); setModo("buscar"); setQ(""); setCampo(""); };
  const nuevo = () => {
    const t = q.trim(), numeros = t.replace(/\D/g, "").length;
    onChange({ ...SIN_CLIENTE, ...(t.includes("@") ? { email: t } : numeros >= 6 ? { phone: t } : { name: t }) });
    setModo("nuevo");
  };
  const escribir = (k: "name" | "email" | "phone", v: string) => { onChange({ ...value, id: null, [k]: v }); setCampo(v); };

  return (
    <div>
      <label htmlFor="cliente-buscar" style={{ display: "block", fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "6px" }}>Cliente (opcional)</label>

      {modo === "buscar" && (
        <>
          <input id="cliente-buscar" type="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, teléfono o mail" style={input} />
          {busqueda && busqueda.lista.length > 0 && <Lista lista={busqueda.lista} onElegir={elegir} />}
          {busqueda?.listo && busqueda.lista.length === 0 && (
            <p style={{ fontSize: "13px", color: "#737373", marginTop: "8px" }}>{busqueda.error ? "No se pudo buscar. Probá de nuevo." : "No está cargado."}</p>
          )}
          <button type="button" onClick={nuevo} style={link}>+ Cargar cliente nuevo</button>
        </>
      )}

      {modo === "elegido" && (
        <div style={{ border: "1px solid #0A0A0A", borderRadius: "8px", padding: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: "14px", fontWeight: 700 }}>✓ {value.name || value.email}</p>
              <p style={{ fontSize: "12px", color: "#737373", overflowWrap: "anywhere" }}>{[faltaTel ? "" : value.phone, value.email].filter(Boolean).join(" · ")}</p>
            </div>
            <button type="button" onClick={quitar} style={{ ...link, padding: "2px 0" }}>Cambiar</button>
          </div>
          {faltaTel && (
            <input type="tel" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} placeholder="Agregar teléfono (opcional)" style={{ ...input, marginTop: "10px" }} />
          )}
        </div>
      )}

      {modo === "nuevo" && (
        <div style={{ border: "1px solid #E8E8E8", borderRadius: "8px", padding: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <p style={{ fontSize: "14px", fontWeight: 700 }}>Cliente nuevo</p>
            <button type="button" onClick={quitar} style={{ ...link, padding: 0 }}>Volver a buscar</button>
          </div>
          <input type="text" value={value.name} onChange={(e) => escribir("name", e.target.value)} placeholder="Nombre y apellido" style={{ ...input, marginBottom: "8px" }} />
          <input type="tel" value={value.phone} onChange={(e) => escribir("phone", e.target.value)} placeholder="Teléfono" style={{ ...input, marginBottom: "8px" }} />
          <input type="email" value={value.email} onChange={(e) => escribir("email", e.target.value)} placeholder="Mail" style={input} />
          {!mailValido(value.email) && <p style={{ fontSize: "12px", color: "#92400E", marginTop: "6px" }}>Ese mail está incompleto.</p>}
          {repetidos.length > 0 && (
            <>
              <p style={{ fontSize: "13px", fontWeight: 600, marginTop: "12px" }}>¿Es alguno de estos? Tocalo y no lo cargás de nuevo.</p>
              <Lista lista={repetidos} onElegir={elegir} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
