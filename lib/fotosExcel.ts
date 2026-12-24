// Fotos chicas de productos para poner adentro del Excel. Se le piden a Cloudinary ya
// achicadas y en JPG (Excel no abre webp); la foto original no se toca.
const MARCA = "/image/upload/";
const LADO = 240; // px: se ve nitida al tamaño de la celda y pesa pocos KB
const MAXIMO = 400;

const chica = (url: string) =>
  /^https:\/\/res\.cloudinary\.com\//.test(url) && url.includes(MARCA)
    ? url.replace(MARCA, `${MARCA}c_pad,b_white,w_${LADO},h_${LADO},f_jpg,q_80/`)
    : null;

// url original -> JPG. La que falla o tarda queda afuera: el Excel sale igual, con ese lugar vacio.
export async function bajarFotos(urls: (string | null | undefined)[]) {
  const pendientes = [...new Set(urls.filter((u): u is string => !!u && !!chica(u)))].slice(0, MAXIMO);
  const fotos = new Map<string, Buffer>();
  const limite = AbortSignal.timeout(20000); // para todas juntas
  const bajar = async () => {
    for (let u = pendientes.shift(); u && !limite.aborted; u = pendientes.shift()) {
      try {
        const r = await fetch(chica(u)!, { signal: AbortSignal.any([limite, AbortSignal.timeout(6000)]) });
        if (r.ok && (r.headers.get("content-type") || "").startsWith("image/jpeg")) fotos.set(u, Buffer.from(await r.arrayBuffer()));
      } catch {}
    }
  };
  await Promise.all(Array.from({ length: 10 }, bajar));
  return fotos;
}
