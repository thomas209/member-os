// Figuras con modelo 3D escaneado (KIRI Engine con el iPhone, recortado y a tamaño real).
// Los archivos van en public/figuras3d/<archivo>.glb (Android y compu) y .usdz (iPhone).
// Para sumar una figura: agregar los dos archivos y una linea aca con el slug del
// producto (el final del link /product/...). Si se reemplaza el archivo, subir "v"
// para que los celulares no muestren el viejo.
type Figura3d = { archivo: string; alto: number; v: number };

const FIGURAS_3D: Record<string, Figura3d> = {
  "kaws-companion-grey-jz6m": { archivo: "kaws-grande", alto: 66, v: 1 }, // Kaws gris grande
};

export function figura3d(slug: string) {
  const f = FIGURAS_3D[slug];
  if (!f) return null;
  return { alto: f.alto, glb: `/figuras3d/${f.archivo}.glb?v=${f.v}`, usdz: `/figuras3d/${f.archivo}.usdz?v=${f.v}` };
}
