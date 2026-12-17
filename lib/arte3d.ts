// Modelo 3D de un cuadro, armado en el momento con su foto y sus medidas.
// No hay archivos que preparar: al cargar las medidas, el cuadro ya se puede ver
// en 3D y en la casa del cliente (GLB para Android, USDZ para iPhone).
//
// Es una caja del tamaño real. Al frente va la foto con un borde blanco (el marco);
// los costados usan ese mismo blanco, asi todo sale de una sola imagen.
import type { Obra } from "@/lib/arte";

export const PROFUNDIDAD_CM = 4; // marco de los cuadros actuales (estimado)
const MARCO_CM = 1.2;
const LADO_FOTO = 1536;

type ObraMedible = Obra & { foto: NonNullable<Obra["foto"]>; medidas: NonNullable<Obra["medidas"]> };

// Solo cuadros con medidas: sin ellas no se puede mostrar a tamaño real
export function tiene3d(obra: Obra): obra is ObraMedible {
  return obra.esCuadro && !!obra.foto && !!obra.medidas && obra.foto.url.includes("/image/upload/");
}

// Foto + borde blanco, en la proporcion exacta del cuadro
export function urlTextura(obra: ObraMedible) {
  const { alto, ancho } = obra.medidas;
  const e = LADO_FOTO / Math.max(alto, ancho);
  const w = Math.round(ancho * e), h = Math.round(alto * e), b = Math.round(MARCO_CM * e);
  const pasos = [obra.foto.recorte, `c_scale,w_${w - b * 2},h_${h - b * 2}`, `c_lpad,b_white,w_${w},h_${h}`, "f_jpg,q_88"].filter(Boolean).join("/");
  return obra.foto.url.replace("/image/upload/", `/image/upload/${pasos}/`);
}

// Cambia sola si cambia la foto o la medida: los celulares no muestran un modelo viejo
export function urlModelo(obra: ObraMedible, tipo: "glb" | "usdz") {
  let n = 5381;
  for (const c of `1|${urlTextura(obra)}|${obra.medidas.alto}x${obra.medidas.ancho}x${PROFUNDIDAD_CM}`) n = ((n * 33) ^ c.charCodeAt(0)) >>> 0;
  return `/arte3d/${n.toString(36)}/${obra.slug}.${tipo}`;
}

// Caja en metros: centrada, apoyada en Y=0, con la espalda en Z=0 y el frente hacia +Z
function caja(anchoCm: number, altoCm: number, profCm: number) {
  const x = anchoCm / 200, h = altoCm / 100, d = profCm / 100;
  const blanco = [0.002, 0.002];
  const caras: { n: number[]; p: number[][]; uv?: number[][] }[] = [
    { n: [0, 0, 1], p: [[-x, 0, d], [x, 0, d], [x, h, d], [-x, h, d]], uv: [[0, 1], [1, 1], [1, 0], [0, 0]] },
    { n: [0, 0, -1], p: [[x, 0, 0], [-x, 0, 0], [-x, h, 0], [x, h, 0]] },
    { n: [1, 0, 0], p: [[x, 0, d], [x, 0, 0], [x, h, 0], [x, h, d]] },
    { n: [-1, 0, 0], p: [[-x, 0, 0], [-x, 0, d], [-x, h, d], [-x, h, 0]] },
    { n: [0, 1, 0], p: [[-x, h, d], [x, h, d], [x, h, 0], [-x, h, 0]] },
    { n: [0, -1, 0], p: [[-x, 0, 0], [x, 0, 0], [x, 0, d], [-x, 0, d]] },
  ];
  return {
    puntos: caras.flatMap((c) => c.p),
    normales: caras.flatMap((c) => c.p.map(() => c.n)),
    uv: caras.flatMap((c) => c.uv ?? c.p.map(() => blanco)), // v hacia abajo, como en GLB
    indices: caras.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)),
    min: [-x, 0, 0], max: [x, h, d],
  };
}

const relleno = (b: Buffer, multiplo: number, con = 0) => Buffer.concat([b, Buffer.alloc((multiplo - (b.length % multiplo)) % multiplo, con)]);

export function armarGlb(foto: Buffer, medidas: { alto: number; ancho: number }, nombre: string): Buffer {
  const c = caja(medidas.ancho, medidas.alto, PROFUNDIDAD_CM);
  const f32 = (v: number[][]) => Buffer.from(new Float32Array(v.flat()).buffer);
  const partes = [f32(c.puntos), f32(c.normales), f32(c.uv), relleno(Buffer.from(new Uint16Array(c.indices).buffer), 4), relleno(foto, 4)];
  const largos = [partes[0].length, partes[1].length, partes[2].length, c.indices.length * 2, foto.length];
  let o = 0;
  const bufferViews = partes.map((p, i) => {
    const v = { buffer: 0, byteOffset: o, byteLength: largos[i], ...(i < 3 ? { target: 34962 } : i === 3 ? { target: 34963 } : {}) };
    o += p.length;
    return v;
  });
  const json = {
    asset: { version: "2.0", generator: "Member OS" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: nombre }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 } }],
    textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ bufferView: 4, mimeType: "image/jpeg" }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: "VEC3", min: c.min.map(Math.fround), max: c.max.map(Math.fround) },
      { bufferView: 1, componentType: 5126, count: 24, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: 24, type: "VEC2" },
      { bufferView: 3, componentType: 5123, count: c.indices.length, type: "SCALAR" },
    ],
    bufferViews, buffers: [{ byteLength: o }],
  };
  const jb = relleno(Buffer.from(JSON.stringify(json)), 4, 0x20);
  const cab = Buffer.alloc(20), cabBin = Buffer.alloc(8);
  cab.writeUInt32LE(0x46546c67, 0); cab.writeUInt32LE(2, 4); cab.writeUInt32LE(28 + jb.length + o, 8);
  cab.writeUInt32LE(jb.length, 12); cab.writeUInt32LE(0x4e4f534a, 16);
  cabBin.writeUInt32LE(o, 0); cabBin.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([cab, jb, cabBin, ...partes]);
}

export function armarUsdz(foto: Buffer, medidas: { alto: number; ancho: number }): Buffer {
  const c = caja(medidas.ancho, medidas.alto, PROFUNDIDAD_CM);
  const t = (v: number[]) => `(${v.map((n) => +n.toFixed(5)).join(", ")})`;
  // subdivisionScheme "none": sin eso el iPhone redondea el cuadro como un ovalo.
  // Sin anclaje fijo: asi se puede colgar en la pared o arrastrar desde el piso.
  const usda = `#usda 1.0
(
    defaultPrim = "Cuadro"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Cuadro" (
    kind = "component"
)
{
    def Mesh "Obra" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        uniform bool doubleSided = 0
        float3[] extent = [${t(c.min)}, ${t(c.max)}]
        int[] faceVertexCounts = [${Array(12).fill(3).join(", ")}]
        int[] faceVertexIndices = [${c.indices.join(", ")}]
        rel material:binding = </Cuadro/Material>
        normal3f[] normals = [${c.normales.map(t).join(", ")}] (
            interpolation = "vertex"
        )
        point3f[] points = [${c.puntos.map(t).join(", ")}]
        texCoord2f[] primvars:st = [${c.uv.map(([u, v]) => t([u, 1 - v])).join(", ")}] (
            interpolation = "vertex"
        )
        uniform token subdivisionScheme = "none"
    }

    def Material "Material"
    {
        token outputs:surface.connect = </Cuadro/Material/Superficie.outputs:surface>

        def Shader "Superficie"
        {
            uniform token info:id = "UsdPreviewSurface"
            color3f inputs:diffuseColor.connect = </Cuadro/Material/Foto.outputs:rgb>
            float inputs:metallic = 0
            float inputs:roughness = 0.8
            token outputs:surface
        }

        def Shader "Coordenadas"
        {
            uniform token info:id = "UsdPrimvarReader_float2"
            string inputs:varname = "st"
            float2 outputs:result
        }

        def Shader "Foto"
        {
            uniform token info:id = "UsdUVTexture"
            asset inputs:file = @obra.jpg@
            float2 inputs:st.connect = </Cuadro/Material/Coordenadas.outputs:result>
            token inputs:sourceColorSpace = "sRGB"
            token inputs:wrapS = "clamp"
            token inputs:wrapT = "clamp"
            float3 outputs:rgb
        }
    }
}
`;
  return zipSinComprimir([{ nombre: "cuadro.usda", datos: Buffer.from(usda) }, { nombre: "obra.jpg", datos: foto }]);
}

// Un USDZ es un zip sin comprimir con cada archivo alineado a 64 bytes
function zipSinComprimir(archivos: { nombre: string; datos: Buffer }[]): Buffer {
  const cuerpo: Buffer[] = [], indice: Buffer[] = [];
  let pos = 0;
  for (const { nombre, datos } of archivos) {
    const n = Buffer.from(nombre), crc = crc32(datos);
    let extra = (64 - ((pos + 30 + n.length) % 64)) % 64;
    if (extra > 0 && extra < 4) extra += 64;
    const ex = Buffer.alloc(extra);
    if (extra) { ex.writeUInt16LE(0x1986, 0); ex.writeUInt16LE(extra - 4, 2); }
    const comun = Buffer.alloc(26);
    comun.writeUInt16LE(20, 0); comun.writeUInt16LE(0x21, 8); // version y fecha (1/1/1980)
    comun.writeUInt32LE(crc, 10); comun.writeUInt32LE(datos.length, 14); comun.writeUInt32LE(datos.length, 18);
    comun.writeUInt16LE(n.length, 22); comun.writeUInt16LE(extra, 24);
    const firma = Buffer.from([0x50, 0x4b, 3, 4]);
    cuerpo.push(firma, comun, n, ex, datos);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4);
    comun.copy(central, 6); central.writeUInt16LE(0, 30); central.writeUInt32LE(pos, 42);
    indice.push(central, n);
    pos += 30 + n.length + extra + datos.length;
  }
  const dir = Buffer.concat(indice), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(dir.length, 12); fin.writeUInt32LE(pos, 16);
  return Buffer.concat([...cuerpo, dir, fin]);
}

function crc32(b: Buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
