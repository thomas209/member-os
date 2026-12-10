"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import ImageUpload from "@/components/admin/ImageUpload";

type Producto = { id: string; name: string; description: string; price: number; isActive: boolean; detalle: string; talles: string; images: string[] };

// Publicar en la web: subir las fotos de estudio, sacar la del celu y publicar.
// Las vendedoras no tocan el precio (si no tiene, no se puede publicar y lo pone Tommy).
export default function PublicarForm({ product }: { product: Producto }) {
  const [esAdmin, setEsAdmin] = useState(false);
  const [fotos, setFotos] = useState<string[]>(product.images);
  const [nuevas, setNuevas] = useState<Set<string>>(new Set());
  const [description, setDescription] = useState(product.description);
  const [precio, setPrecio] = useState(product.price > 0 ? String(product.price) : "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState<"" | "guardado" | "publicado">(product.isActive ? "publicado" : "");

  useEffect(() => {
    fetch("/api/admin/me").then((r) => r.json()).then((d) => setEsAdmin(d.role && d.role !== "VENDEDOR")).catch(() => {});
  }, []);

  const precioNum = esAdmin ? Number(precio.replace(/\./g, "").replace(",", ".")) || 0 : product.price;
  const tienePrecio = precioNum > 0;
  const tieneEstudio = fotos.some((f) => nuevas.has(f));
  const puedePublicar = fotos.length > 0 && tienePrecio;

  const agregar = (urls: string[]) => {
    // Las de estudio van primero (la primera es la que se ve en la tienda).
    setFotos((prev) => [...urls, ...prev.filter((u) => !urls.includes(u))]);
    setNuevas((prev) => new Set([...prev, ...urls]));
  };
  const quitar = (u: string) => setFotos((prev) => prev.filter((x) => x !== u));
  const principal = (u: string) => setFotos((prev) => [u, ...prev.filter((x) => x !== u)]);

  const guardar = async (publicar: boolean) => {
    setError("");
    if (fotos.length === 0) { setError("Dejá al menos una foto"); return; }
    if (publicar && !tienePrecio) { setError(esAdmin ? "Poné el precio para publicarlo" : "No tiene precio: avisale a Tommy para que lo ponga"); return; }
    setGuardando(true);
    try {
      const res = await fetch(`/api/admin/products/${product.id}/publicar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: fotos, description, publicar, ...(esAdmin && precio ? { price: precioNum } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "No se pudo guardar"); return; }
      setListo(data.publicado ? "publicado" : "guardado");
    } catch {
      setError("Sin conexión, probá de nuevo");
    } finally {
      setGuardando(false);
    }
  };

  const check = (ok: boolean, texto: string, opcional = false) => (
    <p style={{ fontSize: "13px", color: ok ? "#16A34A" : opcional ? "#737373" : "#D97706", fontWeight: 600 }}>{ok ? "✓" : opcional ? "○" : "•"} {texto}</p>
  );

  return (
    <div style={{ padding: "24px 20px 48px", maxWidth: "720px" }}>
      <Link href="/admin/publicar" style={{ fontSize: "12px", color: "#737373", textDecoration: "none" }}>← Para publicar</Link>
      <h1 style={{ fontSize: "22px", fontWeight: 700, letterSpacing: "-0.02em", marginTop: "8px" }}>{product.name}</h1>
      <p style={{ fontSize: "13px", color: "#737373" }}>{product.detalle}{product.talles ? " · Talles: " + product.talles : ""}</p>

      {listo === "publicado" && (
        <div style={{ margin: "16px 0", padding: "14px 16px", borderRadius: "14px", backgroundColor: "#DCFCE7", color: "#166534", fontSize: "14px", fontWeight: 600 }}>
          ✓ Está publicado en la web. <Link href="/admin/publicar" style={{ color: "#166534" }}>Seguir con otro →</Link>
        </div>
      )}
      {listo === "guardado" && (
        <div style={{ margin: "16px 0", padding: "14px 16px", borderRadius: "14px", backgroundColor: "#F4F4F4", fontSize: "14px", fontWeight: 600 }}>
          ✓ Fotos guardadas. Todavía no está en la web.
        </div>
      )}

      {/* Fotos */}
      <h2 style={{ fontSize: "14px", fontWeight: 700, margin: "22px 0 8px" }}>Fotos</h2>
      <p style={{ fontSize: "12px", color: "#737373", marginBottom: "10px" }}>Subí las de estudio y sacá la del celu (✕). La primera es la que se ve en la tienda.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: "10px", marginBottom: "12px" }}>
        {fotos.map((u, i) => (
          <div key={u} style={{ position: "relative", borderRadius: "10px", overflow: "hidden", border: i === 0 ? "2px solid #0A0A0A" : "1px solid #E8E8E8", backgroundColor: "#F4F4F4" }}>
            <img src={u} alt="" style={{ width: "100%", aspectRatio: "4/5", objectFit: "cover", display: "block" }} />
            <span style={{ position: "absolute", left: "6px", top: "6px", fontSize: "10px", fontWeight: 700, padding: "3px 7px", borderRadius: "999px", backgroundColor: nuevas.has(u) ? "#0A0A0A" : "white", color: nuevas.has(u) ? "white" : "#525252" }}>
              {i === 0 ? "Principal" : nuevas.has(u) ? "Estudio" : "Actual"}
            </span>
            <button onClick={() => quitar(u)} aria-label="Quitar foto" style={{ position: "absolute", right: "6px", top: "6px", width: "28px", height: "28px", borderRadius: "999px", border: "none", backgroundColor: "rgba(0,0,0,.65)", color: "white", fontSize: "14px", cursor: "pointer" }}>✕</button>
            {i > 0 && (
              <button onClick={() => principal(u)} style={{ position: "absolute", left: "6px", right: "6px", bottom: "6px", padding: "6px", borderRadius: "8px", border: "none", backgroundColor: "rgba(255,255,255,.92)", fontSize: "11px", fontWeight: 700, cursor: "pointer" }}>Hacer principal</button>
            )}
          </div>
        ))}
      </div>
      <ImageUpload onUpload={agregar} multiple label="📷 Subir fotos de estudio" />

      {/* Precio */}
      <h2 style={{ fontSize: "14px", fontWeight: 700, margin: "22px 0 8px" }}>Precio</h2>
      {esAdmin ? (
        <input value={precio} onChange={(e) => setPrecio(e.target.value)} inputMode="numeric" placeholder="Ej: 189000"
          style={{ width: "100%", maxWidth: "240px", padding: "12px 14px", fontSize: "16px", border: "1px solid #D1D1D1", borderRadius: "10px" }} />
      ) : (
        <p style={{ fontSize: "15px", fontWeight: 700, color: tienePrecio ? "#0A0A0A" : "#D97706" }}>
          {tienePrecio ? "$" + product.price.toLocaleString("es-AR") : "Sin precio — lo tiene que poner Tommy"}
        </p>
      )}

      {/* Descripcion */}
      <h2 style={{ fontSize: "14px", fontWeight: 700, margin: "22px 0 8px" }}>Descripción <span style={{ fontWeight: 400, color: "#737373" }}>(opcional)</span></h2>
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="Material, calce, detalles…"
        style={{ width: "100%", padding: "12px 14px", fontSize: "15px", border: "1px solid #D1D1D1", borderRadius: "10px", fontFamily: "inherit" }} />

      {/* Que falta */}
      <div style={{ margin: "22px 0 14px", padding: "14px 16px", border: "1px solid #E8E8E8", borderRadius: "14px", backgroundColor: "white", display: "grid", gap: "4px" }}>
        {check(tieneEstudio || listo === "publicado", "Fotos de estudio subidas")}
        {check(tienePrecio, "Precio")}
        {check(description.trim().length > 0, "Descripción", true)}
      </div>

      {error && <p style={{ color: "#DC2626", fontSize: "13px", fontWeight: 600, marginBottom: "10px" }}>{error}</p>}

      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
        <button onClick={() => guardar(true)} disabled={guardando || !puedePublicar}
          style={{ flex: "1 1 220px", padding: "15px", borderRadius: "12px", border: "none", backgroundColor: puedePublicar ? "#0A0A0A" : "#D1D1D1", color: "white", fontSize: "15px", fontWeight: 700, cursor: puedePublicar ? "pointer" : "not-allowed" }}>
          {guardando ? "Guardando…" : listo === "publicado" ? "Guardar cambios" : "Publicar en la web"}
        </button>
        {listo !== "publicado" && (
          <button onClick={() => guardar(false)} disabled={guardando}
            style={{ flex: "1 1 160px", padding: "15px", borderRadius: "12px", border: "1px solid #0A0A0A", backgroundColor: "white", fontSize: "14px", fontWeight: 600, cursor: "pointer" }}>
            Guardar sin publicar
          </button>
        )}
      </div>
      {esAdmin && (
        <Link href={"/admin/products/" + product.id + "/edit"} style={{ display: "inline-block", marginTop: "16px", fontSize: "12px", color: "#525252" }}>Editar la ficha completa →</Link>
      )}
    </div>
  );
}
