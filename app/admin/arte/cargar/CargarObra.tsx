"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import EsquinasFoto from "@/components/admin/EsquinasFoto";
import { abrirFoto, aArchivo, enderezar, esquinasValidas, type Esquinas } from "@/lib/enderezar";
import { escribirDescripcion, leerMedidas, type DatoObra } from "@/lib/arte";

export type ObraCargada = {
  id: string; slug: string; nombre: string; precio: number; activa: boolean; stock: number; talles: string[];
  datos: Partial<Record<DatoObra, string>>; texto: string; miniatura: string | null;
};

const INICIO: Esquinas = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }];
const ENTERA: Esquinas = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const VACIO = { nombre: "", precio: "", alto: "", ancho: "", tecnica: "", anio: "", marco: "", certificado: "", texto: "" };

const label: React.CSSProperties = { display: "block", fontSize: "13px", fontWeight: 600, color: "#404040", marginBottom: "8px" };
const input: React.CSSProperties = { width: "100%", minWidth: 0, padding: "14px", border: "1px solid #D1D1D1", fontSize: "16px", backgroundColor: "white", borderRadius: 0, fontFamily: "inherit" };
const secundario: React.CSSProperties = { minHeight: "44px", padding: "0 14px", fontSize: "14px", border: "1px solid #D1D1D1", backgroundColor: "white", color: "#0A0A0A", cursor: "pointer" };
const bloque: React.CSSProperties = { marginBottom: "24px" };

async function subir(canvas: HTMLCanvasElement, nombre: string) {
  const fd = new FormData();
  fd.append("file", await aArchivo(canvas, nombre));
  fd.append("tipo", "obra");
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) throw new Error(data.error || "No se pudo subir la foto");
  return data.url as string;
}

// Carga de cuadros desde el celu: foto, marcar las 4 esquinas y los datos.
export default function CargarObra({ categoryId, brandId, obras }: { categoryId: string; brandId: string; obras: ObraCargada[] }) {
  const router = useRouter();
  const [editando, setEditando] = useState<ObraCargada | null>(null);
  const [foto, setFoto] = useState<HTMLCanvasElement | null>(null);
  const [esquinas, setEsquinas] = useState<Esquinas>(INICIO);
  const [detalle, setDetalle] = useState<HTMLCanvasElement | null>(null);
  const [f, setF] = useState(VACIO);
  const [unica, setUnica] = useState(true);
  const [enWeb, setEnWeb] = useState(true);
  const [estado, setEstado] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState<{ texto: string; slug: string | null } | null>(null);
  const previa = useRef<HTMLCanvasElement>(null);
  const miniDetalle = useRef<HTMLCanvasElement>(null);

  const campo = (k: keyof typeof VACIO) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value })) });
  const numero = (k: "alto" | "ancho") => Number(f[k].replace(",", "."));
  const conMedidas = numero("alto") > 0 && numero("ancho") > 0;
  const proporcion = conMedidas ? numero("ancho") / numero("alto") : undefined;
  const validas = esquinasValidas(esquinas);

  // "Asi queda": se recalcula en chico mientras se ajustan las esquinas
  useEffect(() => {
    if (!foto || !validas) return;
    const t = setTimeout(() => {
      const c = previa.current;
      if (!c) return;
      const r = enderezar(foto, esquinas, 560, proporcion);
      c.width = r.width; c.height = r.height;
      c.getContext("2d")!.drawImage(r, 0, 0);
    }, 120);
    return () => clearTimeout(t);
  }, [foto, esquinas, proporcion, validas]);

  useEffect(() => {
    const c = miniDetalle.current;
    if (!detalle || !c) return;
    c.width = 400; c.height = Math.round((400 * detalle.height) / detalle.width);
    c.getContext("2d")!.drawImage(detalle, 0, 0, c.width, c.height);
  }, [detalle]);

  const elegir = (para: "obra" | "detalle") => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(""); setOk(null); setEstado("Abriendo la foto…");
    try {
      if (para === "obra") { setFoto(await abrirFoto(file)); setEsquinas(INICIO); }
      else setDetalle(await abrirFoto(file, 2400));
    } catch (err) { setError((err as Error).message); }
    setEstado("");
  };

  const limpiar = () => { setEditando(null); setFoto(null); setDetalle(null); setF(VACIO); setUnica(true); setEnWeb(true); setError(""); };
  const editar = (o: ObraCargada) => {
    const m = leerMedidas(o.datos.Medidas);
    setEditando(o); setFoto(null); setDetalle(null); setError(""); setOk(null);
    setF({
      nombre: o.nombre, precio: String(o.precio || ""), alto: m ? String(m.alto) : "", ancho: m ? String(m.ancho) : "",
      tecnica: o.datos["Técnica"] || "", anio: o.datos["Año"] || "", marco: o.datos.Marco || "", certificado: o.datos.Certificado || "", texto: o.texto,
    });
    setUnica(o.stock <= 1); setEnWeb(o.activa);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const guardar = async () => {
    setError(""); setOk(null);
    const nombre = f.nombre.trim();
    const precio = Number(f.precio);
    if (!editando && !foto) return setError("Falta la foto del cuadro");
    if (foto && !validas) return setError("Las esquinas quedaron cruzadas: acomodalas sobre los bordes del cuadro");
    if (!nombre) return setError("Falta el nombre de la obra");
    if (enWeb && !precio) return setError("Para mostrarla en la web hace falta el precio");
    if (detalle && !foto) return setError("Para cambiar el detalle subí también la foto del cuadro");
    setEstado("Preparando la foto…");
    try {
      // Deja pintar el cartel antes de procesar la foto grande
      await new Promise((r) => setTimeout(r, 50));
      let images: string[] | null = null;
      if (foto) {
        const lista = enderezar(foto, esquinas, 2400, proporcion);
        setEstado("Subiendo la foto…");
        images = [await subir(lista, "obra")];
        if (detalle) images.push(await subir(detalle, "detalle"));
      }
      setEstado("Guardando…");
      const medidas = conMedidas ? `${f.alto.trim()} × ${f.ancho.trim()} cm (alto × ancho)` : "";
      const description = escribirDescripcion({ Medidas: medidas, "Técnica": f.tecnica, "Año": f.anio, Marco: f.marco, Certificado: f.certificado }, f.texto);

      let res: Response;
      if (editando) {
        // El stock solo se toca si se marca como pieza unica y habia mas de una
        const corregirStock = unica && editando.stock > 1;
        res = await fetch("/api/admin/products/" + editando.id, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: nombre, description, isActive: enWeb, ...(precio && { price: precio }), ...(images && { images }),
            ...(corregirStock && { variants: editando.talles.map((size, i) => ({ size, stock: i === 0 ? 1 : 0 })) }),
          }),
        });
      } else {
        res = await fetch("/api/admin/products", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: nombre, description, brandId, categoryId, gender: "UNISEX", price: precio, isActive: enWeb,
            variants: [{ size: "Único", stock: 1 }],
            images: images!.map((url, i) => ({ url, isPrimary: i === 0, sortOrder: i })),
          }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No se pudo guardar");
      setOk({ texto: `${nombre}: ${editando ? "cambios guardados" : enWeb ? "ya está en la web" : "guardada, sin mostrar en la web"}`, slug: enWeb ? (editando?.slug ?? data.product?.slug ?? null) : null });
      limpiar();
      router.refresh();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { setError((err as Error).message || "Error de conexión"); }
    setEstado("");
  };

  const botonFoto = (texto: string, para: "obra" | "detalle", grande = false) => (
    <label className="obra-archivo" style={{ ...secundario, position: "relative", display: "flex", alignItems: "center", justifyContent: "center", ...(grande ? { width: "100%", minHeight: "180px", border: "1px dashed #A3A3A3", backgroundColor: "#FAFAFA", fontSize: "16px", fontWeight: 600 } : {}) }}>
      {texto}
      <input type="file" accept="image/*" onChange={elegir(para)} disabled={!!estado} aria-label={texto} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }} />
    </label>
  );

  return (
    <div style={{ maxWidth: "560px", margin: "0 auto", padding: "20px 16px 140px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "20px" }}>
        <h1 style={{ fontSize: "22px", fontWeight: 700, letterSpacing: "-0.02em" }}>{editando ? "Editar " + editando.nombre : "Cargar obra"}</h1>
        {editando && <button type="button" onClick={limpiar} style={secundario}>Cancelar</button>}
      </div>

      {ok && (
        <div role="status" style={{ backgroundColor: "#DCFCE7", color: "#166534", padding: "12px 14px", fontSize: "14px", marginBottom: "20px", display: "flex", justifyContent: "space-between", gap: "12px" }}>
          <span>{ok.texto}</span>
          {ok.slug && <a href={"/product/" + ok.slug} target="_blank" rel="noopener noreferrer" style={{ color: "#166534", fontWeight: 700, whiteSpace: "nowrap" }}>Ver en la web</a>}
        </div>
      )}

      <div style={bloque}>
        {!foto ? (
          <>
            {editando?.miniatura && <img src={editando.miniatura} alt={"Foto actual de " + editando.nombre} style={{ display: "block", width: "160px", height: "auto", marginBottom: "12px" }} />}
            {botonFoto(editando ? "Cambiar la foto" : "Sacar o elegir la foto", "obra", !editando)}
            {!editando && <p style={{ fontSize: "14px", lineHeight: 1.5, color: "#595959", marginTop: "10px" }}>De frente, con luz pareja y el cuadro entero. Si sale algo torcido no pasa nada: se endereza en el paso siguiente.</p>}
          </>
        ) : (
          <>
            <p style={{ fontSize: "15px", lineHeight: 1.5, marginBottom: "4px" }}><strong>Llevá cada punto a una esquina del cuadro.</strong> Sin el marco, si ya tiene uno.</p>
            <EsquinasFoto foto={foto} esquinas={esquinas} onChange={setEsquinas} />
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {botonFoto("Otra foto", "obra")}
              <button type="button" onClick={() => setEsquinas(ENTERA)} style={secundario}>Ya está recortada</button>
            </div>
            <p style={{ ...label, marginTop: "24px" }}>Así queda</p>
            <div style={{ background: "#F0F0F0", borderRadius: "18px", padding: "36px 28px", display: "flex", justifyContent: "center" }}>
              {validas
                ? <canvas ref={previa} style={{ display: "block", maxWidth: "100%", height: "auto", border: "6px solid #FFFFFF", boxShadow: "0 18px 30px -12px rgba(0,0,0,0.35), 0 2px 5px rgba(0,0,0,0.12)" }} />
                : <p style={{ fontSize: "14px", color: "#595959" }}>Los puntos quedaron cruzados. Acomodalos.</p>}
            </div>
            <div style={{ display: "flex", gap: "12px", alignItems: "center", marginTop: "16px" }}>
              {detalle && <canvas ref={miniDetalle} style={{ width: "96px", height: "auto", display: "block" }} />}
              {botonFoto(detalle ? "Cambiar el detalle" : "Sumar foto de cerca (opcional)", "detalle")}
            </div>
          </>
        )}
      </div>

      <div style={bloque}><label style={label} htmlFor="ob-nombre">Nombre de la obra</label><input id="ob-nombre" {...campo("nombre")} style={input} /></div>

      <div style={{ ...bloque, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
        <div><label style={label} htmlFor="ob-alto">Alto en cm</label><input id="ob-alto" inputMode="decimal" {...campo("alto")} style={input} /></div>
        <div><label style={label} htmlFor="ob-ancho">Ancho en cm</label><input id="ob-ancho" inputMode="decimal" {...campo("ancho")} style={input} /></div>
        <p style={{ gridColumn: "1 / -1", fontSize: "14px", lineHeight: 1.45, color: "#595959" }}>Con las medidas, el cliente puede verlo en 3D y en su casa a tamaño real.</p>
      </div>

      <div style={{ ...bloque, display: "grid", gridTemplateColumns: "2fr 1fr", gap: "12px" }}>
        <div><label style={label} htmlFor="ob-tec">Técnica</label><input id="ob-tec" placeholder="Acrílico sobre tela" {...campo("tecnica")} style={input} /></div>
        <div><label style={label} htmlFor="ob-anio">Año</label><input id="ob-anio" inputMode="numeric" {...campo("anio")} style={input} /></div>
      </div>

      <div style={bloque}><label style={label} htmlFor="ob-precio">Precio</label>
        <input id="ob-precio" inputMode="numeric" placeholder="$" value={f.precio ? "$" + Number(f.precio).toLocaleString("es-AR") : ""} onChange={(e) => setF((p) => ({ ...p, precio: e.target.value.replace(/[^0-9]/g, "").replace(/^0+/, "") }))} style={input} />
      </div>

      <details style={{ ...bloque, borderTop: "1px solid #E8E8E8", borderBottom: "1px solid #E8E8E8", padding: "14px 0" }} open={!!(editando && (f.marco || f.certificado || f.texto)) || undefined}>
        <summary style={{ fontSize: "15px", fontWeight: 600, cursor: "pointer" }}>Marco, certificado y texto (opcional)</summary>
        <div style={{ display: "grid", gap: "16px", paddingTop: "16px" }}>
          <div><label style={label} htmlFor="ob-marco">Marco</label><input id="ob-marco" placeholder="Blanco, incluido" {...campo("marco")} style={input} /></div>
          <div><label style={label} htmlFor="ob-cert">Certificado</label><input id="ob-cert" placeholder="Firmado por el artista" {...campo("certificado")} style={input} /></div>
          <div><label style={label} htmlFor="ob-texto">Sobre la obra</label><textarea id="ob-texto" rows={4} {...campo("texto")} style={{ ...input, resize: "vertical" }} /></div>
        </div>
      </details>

      {editando && editando.stock > 1 && (
        <label style={{ ...bloque, display: "flex", gap: "12px", alignItems: "flex-start", fontSize: "15px", lineHeight: 1.45, cursor: "pointer" }}>
          <input type="checkbox" checked={unica} onChange={(e) => setUnica(e.target.checked)} style={{ width: "20px", height: "20px", marginTop: "1px", accentColor: "#0A0A0A" }} />
          <span>Es pieza única<br /><span style={{ fontSize: "14px", color: "#595959" }}>Hoy figuran {editando.stock} en stock. Al guardar queda 1, así no se vende dos veces.</span></span>
        </label>
      )}
      <label style={{ ...bloque, display: "flex", gap: "12px", alignItems: "center", fontSize: "15px", cursor: "pointer" }}>
        <input type="checkbox" checked={enWeb} onChange={(e) => setEnWeb(e.target.checked)} style={{ width: "20px", height: "20px", accentColor: "#0A0A0A" }} />
        Mostrar en la web
      </label>

      {!editando && obras.length > 0 && (
        <section style={{ marginTop: "40px" }}>
          <h2 style={{ fontSize: "17px", fontWeight: 600, marginBottom: "4px" }}>Cuadros cargados</h2>
          {obras.map((o) => (
            <button key={o.id} type="button" onClick={() => editar(o)} style={{ display: "flex", width: "100%", alignItems: "center", gap: "14px", padding: "12px 0", border: "none", borderBottom: "1px solid #E8E8E8", background: "none", textAlign: "left", cursor: "pointer", font: "inherit" }}>
              {o.miniatura ? <img src={o.miniatura} alt="" style={{ width: "56px", height: "56px", objectFit: "cover" }} /> : <span style={{ width: "56px", height: "56px", background: "#F0F0F0" }} />}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: "15px", fontWeight: 600 }}>{o.nombre}</span>
                <span style={{ display: "block", fontSize: "14px", color: "#595959" }}>
                  ${o.precio.toLocaleString("es-AR")} · {o.activa ? "en la web" : "oculta"}{o.stock !== 1 ? ` · ${o.stock} en stock` : ""}{o.datos.Medidas ? "" : " · sin medidas"}
                </span>
              </span>
              <span style={{ fontSize: "14px", textDecoration: "underline", textUnderlineOffset: "3px" }}>Editar</span>
            </button>
          ))}
        </section>
      )}

      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, padding: "12px 16px calc(12px + env(safe-area-inset-bottom))", backgroundColor: "white", borderTop: "1px solid #E8E8E8", zIndex: 20 }}>
        {error && <p role="alert" style={{ color: "#DC2626", fontSize: "14px", maxWidth: "528px", margin: "0 auto 10px" }}>{error}</p>}
        <button type="button" onClick={guardar} disabled={!!estado}
          style={{ display: "block", width: "100%", maxWidth: "528px", margin: "0 auto", minHeight: "54px", backgroundColor: "#0A0A0A", color: "white", border: "none", fontSize: "16px", fontWeight: 600, cursor: "pointer", opacity: estado ? 0.6 : 1 }}>
          {estado || (editando ? "Guardar cambios" : "Guardar obra")}
        </button>
      </div>
    </div>
  );
}
