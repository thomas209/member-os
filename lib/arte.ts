// Seccion Arte (/arte): todo lo que distingue a un cuadro o una figura de una
// zapatilla sale de aca. No usa columnas nuevas en la base:
//  - cuadro  = categoria "arte" + marca Member Club (los pinta Thomas Caronia)
//  - figura  = cualquier otra marca dentro de "arte" (ej: Kaws)
//  - Tecnica, medidas, año, etc. van en la descripcion, una por renglon
//    ("Técnica: Acrílico sobre tela"). La pantalla "Cargar obra" las escribe
//    asi, y tambien se pueden editar a mano en Productos.
import { calculateTransferDiscount } from "@/lib/bankDetails";

export const CATEGORIA_ARTE = "arte";
export const ARTISTA = "Thomas Caronia";
const MARCA_CUADROS = "member club";

export const esMarcaDeCuadros = (marca: string) => marca.trim().toLowerCase() === MARCA_CUADROS;

// ---------- Datos de la obra (dentro de la descripcion) ----------

export const DATOS_OBRA = ["Medidas", "Técnica", "Año", "Marco", "Certificado"] as const;
export type DatoObra = (typeof DATOS_OBRA)[number];

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export function leerDescripcion(descripcion: string | null | undefined) {
  const datos: Partial<Record<DatoObra, string>> = {};
  const texto: string[] = [];
  for (const renglon of (descripcion || "").split(/\r?\n/)) {
    const m = renglon.match(/^\s*([^:]{2,14}):\s*(.+?)\s*$/);
    const clave = m && DATOS_OBRA.find((d) => sinTildes(d) === sinTildes(m[1]));
    if (m && clave) datos[clave] = m[2];
    else if (renglon.trim()) texto.push(renglon.trim());
  }
  return { datos, texto: texto.join("\n") };
}

export function escribirDescripcion(datos: Partial<Record<DatoObra, string>>, texto: string) {
  const renglones = DATOS_OBRA.filter((d) => datos[d]?.trim()).map((d) => `${d}: ${datos[d]!.trim()}`);
  return [...renglones, texto.trim()].filter(Boolean).join("\n");
}

// "100 × 120 cm" -> { alto: 100, ancho: 120 } (siempre alto × ancho)
export function leerMedidas(medidas: string | undefined) {
  const m = medidas?.match(/(\d+(?:[.,]\d+)?)\s*(?:cm)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i);
  if (!m) return null;
  const alto = Number(m[1].replace(",", "."));
  const ancho = Number(m[2].replace(",", "."));
  return alto > 0 && ancho > 0 ? { alto, ancho } : null;
}

// ---------- Fotos ----------

// Los primeros cuadros se cargaron con la foto torcida y con el piso a la vista.
// Cloudinary los endereza al vuelo (no se toca el archivo ni la pintura). Se
// reconoce por la foto: cuando se cargue una nueva, esto deja de aplicarse solo.
type Enderezada = { recorte: string; proporcion: number; detalle: string };
const COLECTIVO: Enderezada = {
  recorte: "c_scale,w_1280,h_1600/e_distort:65:0:1534:18:1569:1865:0:1859/c_crop,g_north_west,x_155,y_316,w_1290,h_1228",
  proporcion: 1290 / 1228,
  detalle: "c_crop,g_north_west,x_257,y_374,w_980,h_620",
};
const ENDEREZADAS: Record<string, Enderezada> = {
  clnoizzzopnqyhwfkn4z: COLECTIVO,
  emvvyg6is79gaz6vdlqg: COLECTIVO,
  swvuwjvfl5yh8pbby3fy: {
    recorte: "c_scale,w_1280,h_1600/e_distort:76:0:1459:31:1470:1779:0:1775/c_crop,g_north_west,x_116,y_230,w_1288,h_1162",
    proporcion: 1288 / 1162,
    detalle: "c_crop,g_north_west,x_154,y_270,w_980,h_620",
  },
};
const enderezada = (url: string) => Object.entries(ENDEREZADAS).find(([id]) => url.includes(id))?.[1];

export type FotoArte = {
  url: string;
  recorte?: string;
  // ancho / alto, si se conoce (evita saltos al cargar)
  proporcion?: number;
};

// Pide la foto a Cloudinary en el tamaño justo y con la mejor calidad.
export function urlFoto(foto: FotoArte, ancho: number) {
  const marca = "/image/upload/";
  if (!foto.url.includes("res.cloudinary.com") || !foto.url.includes(marca)) return foto.url;
  const pasos = [foto.recorte, `f_auto,q_auto:best,c_limit,w_${ancho}`].filter(Boolean).join("/");
  return foto.url.replace(marca, `${marca}${pasos}/`);
}

const ANCHOS = [400, 640, 960, 1280, 1680, 2200];
export const srcSetFoto = (foto: FotoArte) => ANCHOS.map((w) => `${urlFoto(foto, w)} ${w}w`).join(", ");

// ---------- Obra lista para mostrar ----------

type ProductoArte = {
  id: string;
  slug: string;
  name: string;
  price: { toString(): string };
  description: string | null;
  brand: { name: string };
  images: { url: string }[];
  variants: { id: string; size: string; stock: number }[];
};

export type Obra = {
  id: string;
  slug: string;
  nombre: string;
  marca: string;
  autor: string;
  esCuadro: boolean;
  precio: number;
  precioTransferencia: number | null;
  foto: FotoArte | null;
  detalle: FotoArte | null;
  fotos: string[];
  datos: Partial<Record<DatoObra, string>>;
  texto: string;
  medidas: { alto: number; ancho: number } | null;
  etiqueta: string;
  variante: { id: string; size: string; stock: number } | null;
  disponible: boolean;
};

export function aObra(p: ProductoArte): Obra {
  const esCuadro = esMarcaDeCuadros(p.brand.name);
  const { datos, texto } = leerDescripcion(p.description);
  const medidas = leerMedidas(datos.Medidas);
  const stock = p.variants.reduce((a, v) => a + v.stock, 0);
  const precio = Number(p.price.toString());
  const descuento = calculateTransferDiscount([{ price: precio, quantity: 1 }]);

  let foto: FotoArte | null = p.images[0] ? { url: p.images[0].url } : null;
  let detalle: FotoArte | null = null;
  if (esCuadro && foto) {
    const conArreglo = p.images.find((i) => enderezada(i.url));
    if (conArreglo) {
      const e = enderezada(conArreglo.url)!;
      // Con las medidas cargadas se lleva a la proporcion real (la foto se saco algo inclinada)
      const real = medidas ? medidas.ancho / medidas.alto : e.proporcion;
      const ajuste = medidas ? `/c_scale,w_1290,h_${Math.round(1290 / real)}` : "";
      foto = { url: conArreglo.url, recorte: e.recorte + ajuste, proporcion: real };
      detalle = { url: conArreglo.url, recorte: `${e.recorte}/${e.detalle}` };
    } else {
      if (medidas) foto.proporcion = medidas.ancho / medidas.alto;
      // Con segunda foto, esa es el detalle. Si no, un acercamiento de la misma.
      detalle = p.images[1] ? { url: p.images[1].url } : { url: foto.url, recorte: "c_crop,g_center,w_0.7,h_0.5" };
    }
  }

  return {
    id: p.id,
    slug: p.slug,
    nombre: p.name,
    marca: p.brand.name,
    autor: esCuadro ? ARTISTA : p.brand.name,
    esCuadro,
    precio,
    precioTransferencia: descuento > 0 ? precio - descuento : null,
    foto,
    detalle,
    fotos: p.images.map((i) => i.url),
    datos,
    // Texto generico de la primera carga: no suma nada en la ficha
    texto: /^obra original de member club\.?$/i.test(texto) ? "" : texto,
    medidas,
    etiqueta: !esCuadro ? "Figura original" : stock === 1 ? "Pieza única" : "Obra original",
    variante: p.variants.find((v) => v.stock > 0) ?? p.variants[0] ?? null,
    disponible: stock > 0,
  };
}

export const pesos = (n: number) => "$" + n.toLocaleString("es-AR");

// El mismo cuadro quedo cargado dos veces (Ritmo Urbano y Movimiento Colectivo).
// Hasta que se de de baja uno desde Productos, en /arte se muestra una sola vez.
export function sinRepetidas(obras: Obra[]): Obra[] {
  const vistas = new Set<string>();
  return obras.filter((o) => {
    const clave = o.foto?.recorte?.split("/c_scale,w_1290")[0];
    if (!clave) return true;
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}
