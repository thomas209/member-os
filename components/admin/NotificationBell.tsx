"use client";
import { useEffect, useRef, useState } from "react";

type Item = { id: string; at: string; title: string; detail: string; href: string };
const KEY = "memberos.notif.vistas"; // fecha del ultimo vistazo (en este navegador)

function leerVisto() {
  try { return Number(localStorage.getItem(KEY) || 0); } catch { return 0; }
}

// Campanita del panel: avisos de stock restado por vendedoras y cierres con diferencia.
// Se actualiza sola cada minuto.
export default function NotificationBell({ dark = true }: { dark?: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [visto, setVisto] = useState(0);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisto(leerVisto());
    const cargar = () => fetch("/api/admin/notifications").then((r) => (r.ok ? r.json() : null)).then((d) => d && setItems(d.items || [])).catch(() => {});
    cargar();
    const t = setInterval(cargar, 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!open) return;
    const cerrar = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", cerrar);
    return () => document.removeEventListener("mousedown", cerrar);
  }, [open]);

  const nuevas = items.filter((i) => +new Date(i.at) > visto).length;

  const abrir = () => {
    // Flotante (position: fixed) para que no lo recorte la barra lateral con scroll.
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 8, left: Math.max(12, Math.min(r.left, window.innerWidth - 332)) });
    setOpen((o) => !o);
    const ahora = Date.now();
    try { localStorage.setItem(KEY, String(ahora)); } catch {}
    // el numerito se apaga recien al cerrar, asi se ve cuales eran nuevas
    setTimeout(() => setVisto(ahora), 0);
  };

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button onClick={abrir} aria-label="Avisos" style={{ position: "relative", background: "none", border: "1px solid " + (dark ? "#262626" : "#E8E8E8"), borderRadius: "999px", width: "34px", height: "34px", cursor: "pointer", color: dark ? "rgba(255,255,255,.8)" : "#0A0A0A", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
        {nuevas > 0 && (
          <span style={{ position: "absolute", top: "-4px", right: "-4px", minWidth: "18px", height: "18px", padding: "0 5px", borderRadius: "9px", background: "#DC2626", color: "white", fontSize: "11px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{nuevas}</span>
        )}
      </button>
      {open && (
        <div style={{ position: "fixed", top: pos.top + "px", left: pos.left + "px", zIndex: 200, width: "320px", maxWidth: "calc(100vw - 24px)", maxHeight: "420px", overflowY: "auto", background: "white", color: "#0A0A0A", border: "1px solid #E8E8E8", borderRadius: "14px", boxShadow: "0 10px 30px rgba(0,0,0,.15)" }}>
          <p style={{ fontSize: "11px", fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: "#737373", padding: "12px 14px 6px" }}>Avisos · últimos 14 días</p>
          {items.length === 0 && <p style={{ fontSize: "13px", color: "#737373", padding: "8px 14px 14px" }}>No hay avisos.</p>}
          {items.map((i) => (
            <a key={i.id} href={i.href} style={{ display: "block", padding: "10px 14px", borderTop: "1px solid #F4F4F4", textDecoration: "none", color: "inherit", background: +new Date(i.at) > visto ? "#FEF3C7" : "white" }}>
              <p style={{ fontSize: "13px", fontWeight: 600 }}>{i.title}</p>
              <p style={{ fontSize: "12px", color: "#525252", marginTop: "2px" }}>{i.detail}</p>
              <p style={{ fontSize: "11px", color: "#A3A3A3", marginTop: "2px" }}>{new Date(i.at).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })}</p>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
