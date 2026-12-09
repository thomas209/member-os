"use client";
import { useEffect, useRef, useState } from "react";
import { compressImage } from "@/components/admin/ImageUpload";

// Carga rapida de stock desde el celu, parado en el local:
// foto -> nombre -> marca/categoria -> talles con +/- -> guardar.
// Si no tiene precio, queda solo como inventario (oculto de la web).

const SIZES_ZAPATILLAS = ["36", "37", "38", "39", "40", "41", "42", "43", "44", "45"];
const SIZES_ROPA = ["XS", "S", "M", "L", "XL", "XXL"];

type Opcion = { id: string; name: string };

function guardado(key: string) {
  try { return localStorage.getItem(key) || ""; } catch { return ""; }
}
function guardar(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch {}
}

export default function CargarStockPage() {
  const [brands, setBrands] = useState<Opcion[]>([]);
  const [categories, setCategories] = useState<Opcion[]>([]);
  const [fotos, setFotos] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [name, setName] = useState("");
  const [brandId, setBrandId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [stock, setStock] = useState<Record<string, number>>({});
  const [extraSizes, setExtraSizes] = useState<string[]>([]);
  const [otroTalle, setOtroTalle] = useState("");
  const [price, setPrice] = useState("");
  const [enWeb, setEnWeb] = useState(false);
  const [nuevaMarca, setNuevaMarca] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [cargados, setCargados] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/admin/brands").then(r => r.json()).then(d => setBrands(d.brands || []));
    fetch("/api/admin/categories").then(r => r.json()).then(d => setCategories(d.categories || []));
    // Se recuerda la ultima marca/categoria: en el local se suele cargar por tandas.
    setBrandId(guardado("stockCargar.brandId"));
    setCategoryId(guardado("stockCargar.categoryId"));
  }, []);

  const catName = (categories.find(c => c.id === categoryId)?.name || "").toLowerCase();
  const baseSizes = catName.includes("ropa") || catName.includes("remera") || catName.includes("buzo") || catName.includes("campera") || catName.includes("pantal")
    ? SIZES_ROPA
    : catName.includes("zapatilla")
      ? SIZES_ZAPATILLAS
      : ["U", ...SIZES_ROPA, ...SIZES_ZAPATILLAS];
  const sizes = [...baseSizes, ...extraSizes.filter(s => !baseSizes.includes(s))];
  const totalUnidades = Object.values(stock).reduce((a, b) => a + b, 0);
  const tienePrecio = Number(price) > 0;

  const onFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setSubiendo(true);
    setError("");
    try {
      for (const file of files) {
        const comprimida = await compressImage(file);
        const fd = new FormData();
        fd.append("file", comprimida);
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok || !data.url) throw new Error(data.error || "Error al subir");
        setFotos(prev => [...prev, data.url]);
      }
    } catch (err: any) {
      setError(err.message || "No se pudo subir la foto");
    }
    setSubiendo(false);
  };

  const cambiarStock = (size: string, delta: number) => {
    setStock(prev => {
      const n = Math.max(0, (prev[size] || 0) + delta);
      const copia = { ...prev };
      if (n === 0) delete copia[size]; else copia[size] = n;
      return copia;
    });
  };

  const agregarTalle = () => {
    const t = otroTalle.trim().toUpperCase();
    if (!t) return;
    if (!sizes.includes(t)) setExtraSizes(prev => [...prev, t]);
    cambiarStock(t, 1);
    setOtroTalle("");
  };

  const crearMarca = async () => {
    const nombre = (nuevaMarca || "").trim();
    if (!nombre) return;
    const slug = nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const res = await fetch("/api/admin/brands", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nombre, slug }) });
    const data = await res.json();
    if (!res.ok) { setError(data.error || "No se pudo crear la marca"); return; }
    setBrands(prev => [...prev, data.brand].sort((a, b) => a.name.localeCompare(b.name)));
    elegirMarca(data.brand.id);
    setNuevaMarca(null);
  };

  const elegirMarca = (id: string) => { setBrandId(id); guardar("stockCargar.brandId", id); };
  const elegirCategoria = (id: string) => { setCategoryId(id); guardar("stockCargar.categoryId", id); setStock({}); setExtraSizes([]); };

  const onGuardar = async () => {
    setError("");
    setOk("");
    if (!fotos.length) return setError("Sacale una foto");
    if (!name.trim()) return setError("Poné el nombre");
    if (!brandId) return setError("Elegí la marca");
    if (!categoryId) return setError("Elegí la categoría");
    if (!totalUnidades) return setError("Cargá al menos un talle con stock");
    setGuardando(true);
    try {
      const variants = sizes.filter(s => stock[s]).map(s => ({ size: s, stock: stock[s] }));
      const res = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          brandId,
          categoryId,
          price: tienePrecio ? Number(price) : 0,
          isActive: tienePrecio && enWeb,
          variants,
          images: fotos.map((url, i) => ({ url, isPrimary: i === 0, sortOrder: i })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al guardar");
      setOk(`✓ ${name.trim()} · ${totalUnidades} u. · ${tienePrecio && enWeb ? "en la web" : "solo local"}`);
      setCargados(n => n + 1);
      // Se mantienen marca y categoria para cargar el siguiente rapido.
      setFotos([]); setName(""); setStock({}); setExtraSizes([]); setPrice(""); setEnWeb(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setError(err.message || "Error de conexión");
    }
    setGuardando(false);
  };

  const label: React.CSSProperties = { display: "block", fontSize: "11px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#737373", marginBottom: "10px" };
  const input: React.CSSProperties = { width: "100%", padding: "14px", border: "1px solid #D1D1D1", fontSize: "16px", outline: "none", backgroundColor: "white", borderRadius: 0 };
  const chip = (activo: boolean): React.CSSProperties => ({ flexShrink: 0, padding: "10px 14px", fontSize: "14px", border: "1px solid " + (activo ? "#0A0A0A" : "#D1D1D1"), backgroundColor: activo ? "#0A0A0A" : "white", color: activo ? "white" : "#0A0A0A", cursor: "pointer", whiteSpace: "nowrap" });
  const fila: React.CSSProperties = { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px", WebkitOverflowScrolling: "touch" };
  const bloque: React.CSSProperties = { marginBottom: "28px" };
  const btnPaso: React.CSSProperties = { width: "44px", height: "44px", border: "1px solid #D1D1D1", backgroundColor: "white", fontSize: "20px", cursor: "pointer" };

  return (
    <div style={{ maxWidth: "560px", margin: "0 auto", padding: "20px 16px 120px" }}>
      <a href="/admin/stock" style={{ fontSize: "12px", color: "#737373", textDecoration: "none" }}>← Stock</a>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", margin: "8px 0 20px" }}>
        <h1 style={{ fontSize: "22px", fontWeight: 700, letterSpacing: "-0.02em" }}>Cargar stock</h1>
        {cargados > 0 && <span style={{ fontSize: "12px", color: "#737373" }}>{cargados} cargado{cargados === 1 ? "" : "s"}</span>}
      </div>

      {ok && <div style={{ backgroundColor: "#DCFCE7", color: "#166534", padding: "12px 14px", fontSize: "14px", marginBottom: "20px" }}>{ok}</div>}

      {/* FOTO */}
      <div style={bloque}>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFoto} style={{ display: "none" }} />
        {fotos.length === 0 ? (
          <button type="button" onClick={() => fileRef.current?.click()} disabled={subiendo}
            style={{ width: "100%", aspectRatio: "4 / 5", maxHeight: "60vh", border: "1px dashed #A3A3A3", backgroundColor: "#FAFAFA", fontSize: "16px", fontWeight: 600, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "8px" }}>
            <span style={{ fontSize: "36px" }}>📷</span>
            {subiendo ? "Subiendo…" : "Sacar foto"}
          </button>
        ) : (
          <div style={fila}>
            {fotos.map((url, i) => (
              <div key={url} style={{ position: "relative", flexShrink: 0 }}>
                <img src={url} alt="" style={{ width: "120px", height: "150px", objectFit: "cover", display: "block" }} />
                <button type="button" onClick={() => setFotos(f => f.filter(u => u !== url))}
                  style={{ position: "absolute", top: "4px", right: "4px", width: "28px", height: "28px", border: "none", backgroundColor: "rgba(0,0,0,0.6)", color: "white", fontSize: "14px", cursor: "pointer" }}>✕</button>
                {i === 0 && <span style={{ position: "absolute", bottom: "4px", left: "4px", fontSize: "10px", backgroundColor: "white", padding: "2px 6px" }}>PRINCIPAL</span>}
              </div>
            ))}
            <button type="button" onClick={() => fileRef.current?.click()} disabled={subiendo}
              style={{ flexShrink: 0, width: "120px", height: "150px", border: "1px dashed #A3A3A3", backgroundColor: "#FAFAFA", fontSize: "13px", cursor: "pointer" }}>
              {subiendo ? "Subiendo…" : "+ Otra foto"}
            </button>
          </div>
        )}
      </div>

      {/* NOMBRE */}
      <div style={bloque}>
        <label style={label}>Nombre</label>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Ej: Air Force 1 Blanca" style={input} />
      </div>

      {/* MARCA */}
      <div style={bloque}>
        <label style={label}>Marca</label>
        <div style={fila}>
          {brands.map(b => <button key={b.id} type="button" onClick={() => elegirMarca(b.id)} style={chip(brandId === b.id)}>{b.name}</button>)}
          {nuevaMarca === null && <button type="button" onClick={() => setNuevaMarca("")} style={{ ...chip(false), borderStyle: "dashed" }}>+ Nueva</button>}
        </div>
        {nuevaMarca !== null && (
          <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
            <input autoFocus value={nuevaMarca} onChange={e => setNuevaMarca(e.target.value)} placeholder="Nombre de la marca" style={input} />
            <button type="button" onClick={crearMarca} style={{ ...chip(true), padding: "0 18px" }}>Crear</button>
            <button type="button" onClick={() => setNuevaMarca(null)} style={{ ...chip(false), padding: "0 14px" }}>✕</button>
          </div>
        )}
      </div>

      {/* CATEGORIA */}
      <div style={bloque}>
        <label style={label}>Categoría</label>
        <div style={fila}>
          {categories.map(c => <button key={c.id} type="button" onClick={() => elegirCategoria(c.id)} style={chip(categoryId === c.id)}>{c.name}</button>)}
        </div>
      </div>

      {/* TALLES */}
      <div style={bloque}>
        <label style={label}>Stock por talle {totalUnidades > 0 && <span style={{ color: "#0A0A0A" }}>· {totalUnidades} u.</span>}</label>
        <div style={{ border: "1px solid #E8E8E8", backgroundColor: "white" }}>
          {sizes.map(s => {
            const n = stock[s] || 0;
            return (
              <div key={s} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 6px 6px 14px", borderBottom: "1px solid #F4F4F4" }}>
                <span style={{ fontFamily: "monospace", fontWeight: 600, fontSize: "15px", color: n ? "#0A0A0A" : "#A3A3A3" }}>{s === "U" ? "Único" : s}</span>
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <button type="button" onClick={() => cambiarStock(s, -1)} style={{ ...btnPaso, opacity: n ? 1 : 0.35 }}>−</button>
                  <span style={{ width: "36px", textAlign: "center", fontSize: "16px", fontWeight: 700 }}>{n}</span>
                  <button type="button" onClick={() => cambiarStock(s, 1)} style={btnPaso}>+</button>
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
          <input value={otroTalle} onChange={e => setOtroTalle(e.target.value)} placeholder="Otro talle (ej: 40.5)" style={input} />
          <button type="button" onClick={agregarTalle} style={{ ...chip(false), padding: "0 18px" }}>Agregar</button>
        </div>
      </div>

      {/* PRECIO + WEB */}
      <div style={bloque}>
        <label style={label}>Precio (opcional)</label>
        <input value={price} onChange={e => { setPrice(e.target.value.replace(/[^0-9]/g, "")); }} inputMode="numeric" placeholder="$" style={input} />
      </div>

      <div style={{ ...bloque, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px", border: "1px solid #E8E8E8", backgroundColor: "white" }}>
        <div>
          <p style={{ fontSize: "15px", fontWeight: 600 }}>Mostrar en la web</p>
          <p style={{ fontSize: "12px", color: "#737373", marginTop: "2px" }}>{tienePrecio ? (enWeb ? "Se publica al guardar" : "Queda solo como stock del local") : "Poné el precio para poder publicarlo"}</p>
        </div>
        <button type="button" role="switch" aria-checked={tienePrecio && enWeb} disabled={!tienePrecio} onClick={() => setEnWeb(v => !v)}
          style={{ width: "52px", height: "30px", borderRadius: "15px", border: "none", backgroundColor: tienePrecio && enWeb ? "#16A34A" : "#D1D1D1", position: "relative", cursor: tienePrecio ? "pointer" : "not-allowed", opacity: tienePrecio ? 1 : 0.5, flexShrink: 0 }}>
          <span style={{ position: "absolute", top: "3px", left: tienePrecio && enWeb ? "25px" : "3px", width: "24px", height: "24px", borderRadius: "12px", backgroundColor: "white", transition: "left .15s" }} />
        </button>
      </div>

      {error && <p style={{ color: "#DC2626", fontSize: "14px", marginBottom: "12px" }}>{error}</p>}

      {/* GUARDAR fijo abajo, a mano del pulgar */}
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, padding: "12px 16px calc(12px + env(safe-area-inset-bottom))", backgroundColor: "rgba(255,255,255,0.96)", borderTop: "1px solid #E8E8E8", zIndex: 20 }}>
        <button type="button" onClick={onGuardar} disabled={guardando || subiendo}
          style={{ display: "block", width: "100%", maxWidth: "528px", margin: "0 auto", padding: "16px", backgroundColor: "#0A0A0A", color: "white", border: "none", fontSize: "15px", fontWeight: 600, letterSpacing: "0.04em", cursor: "pointer", opacity: guardando || subiendo ? 0.6 : 1 }}>
          {guardando ? "Guardando…" : `Guardar${totalUnidades ? ` · ${totalUnidades} u.` : ""}`}
        </button>
      </div>
    </div>
  );
}
