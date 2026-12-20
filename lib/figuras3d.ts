// Figuras con modelo 3D escaneado (KIRI Engine con el iPhone, recortado y a tamaño real).
// Los archivos van en public/figuras3d/<slug>.glb (Android y compu) y .usdz (iPhone).
// Para sumar una figura: agregar los dos archivos y una linea aca. Si se reemplaza
// el archivo, subir "v" para que los celulares no muestren el viejo.
type Figura3d = { alto: number; v: number };

const FIGURAS_3D: Record<string, Figura3d> = {
  "kaws-iiypnn": { alto: 66, v: 1 },
};

export function figura3d(slug: string) {
  const f = FIGURAS_3D[slug];
  if (!f) return null;
  return { alto: f.alto, glb: `/figuras3d/${slug}.glb?v=${f.v}`, usdz: `/figuras3d/${slug}.usdz?v=${f.v}` };
}
