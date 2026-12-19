"use client";
import { useEffect, useRef, useState } from "react";

// Busca en la lista mientras escribis, sin recargar: por nombre, marca o color.
// Sin tildes ni mayusculas ("nike air" encuentra "Nike Air Force 1").
const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function BuscarProducto({ total }: { total: number }) {
  const [q, setQ] = useState("");
  const [vistos, setVistos] = useState(total);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const palabras = normal(q).split(/\s+/).filter(Boolean);
    let n = 0;
    document.querySelectorAll<HTMLElement>("tr[data-q]").forEach((tr) => {
      const ok = palabras.every((p) => (tr.dataset.q || "").includes(p));
      tr.style.display = ok ? "" : "none";
      if (ok) n++;
    });
    setVistos(n);
  }, [q]);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
      <input
        ref={ref}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar por nombre, marca o color"
        autoComplete="off"
        enterKeyHint="search"
        style={{ flex: 1, maxWidth: "420px", padding: "12px 14px", fontSize: "16px", border: "1px solid #D1D1D1", borderRadius: "10px", outline: "none" }}
      />
      {q && <span style={{ fontSize: "13px", color: "#737373", whiteSpace: "nowrap" }}>{vistos} de {total}</span>}
    </div>
  );
}
