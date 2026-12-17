// Endereza la foto de un cuadro a partir de sus 4 esquinas, en el navegador.
// Solo corrige la perspectiva: no toca colores ni inventa pintura.
export type Punto = { x: number; y: number }; // 0 a 1, relativo a la foto
export type Esquinas = [Punto, Punto, Punto, Punto]; // arriba-izq, arriba-der, abajo-der, abajo-izq

// Coeficientes que llevan un punto (u,v) del resultado al punto de la foto original
export function homografia(q: Punto[]) {
  const [a, b, c, d] = q;
  const dx1 = b.x - c.x, dx2 = d.x - c.x, sx = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, sy = a.y - b.y + c.y - d.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y, g, h];
}

// Cuadrilatero valido: las 4 esquinas en orden y sin cruzarse
export function esquinasValidas(e: Esquinas) {
  let signo = 0;
  for (let i = 0; i < 4; i++) {
    const a = e[i], b = e[(i + 1) % 4], c = e[(i + 2) % 4];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 0.002) return false;
    if (signo && Math.sign(z) !== signo) return false;
    signo = Math.sign(z);
  }
  return true;
}

// proporcion: ancho / alto real del cuadro. Sin medidas, se estima con los lados.
export function enderezar(origen: HTMLCanvasElement, esquinas: Esquinas, lado: number, proporcion?: number): HTMLCanvasElement {
  const W = origen.width, H = origen.height;
  const q = esquinas.map((p) => ({ x: p.x * W, y: p.y * H }));
  const dist = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y);
  const anchoFoto = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  const altoFoto = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const r = proporcion || anchoFoto / altoFoto;
  // No se agranda mas de lo que da la foto
  const mayor = Math.min(lado, Math.round(Math.max(anchoFoto, altoFoto)));
  const w = Math.max(1, Math.round(r >= 1 ? mayor : mayor * r));
  const h = Math.max(1, Math.round(r >= 1 ? mayor / r : mayor));

  const src = origen.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const salida = document.createElement("canvas");
  salida.width = w; salida.height = h;
  const ctx = salida.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  const out = img.data;
  const [m0, m1, m2, m3, m4, m5, m6, m7] = homografia(q);
  // Si la salida es bastante mas chica que la foto, se promedian varias muestras (sin dientes)
  const paso = Math.max(1, Math.min(3, Math.round(Math.max(anchoFoto / w, altoFoto / h))));
  let o = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, o += 4) {
      let R = 0, G = 0, B = 0;
      for (let j = 0; j < paso; j++) for (let i = 0; i < paso; i++) {
        const u = (x + (i + 0.5) / paso) / w, v = (y + (j + 0.5) / paso) / h;
        const k = m6 * u + m7 * v + 1;
        let sx = (m0 * u + m1 * v + m2) / k - 0.5, sy = (m3 * u + m4 * v + m5) / k - 0.5;
        sx = sx < 0 ? 0 : sx > W - 1.001 ? W - 1.001 : sx;
        sy = sy < 0 ? 0 : sy > H - 1.001 ? H - 1.001 : sy;
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0;
        const p = (y0 * W + x0) * 4, s = p + W * 4;
        const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
        R += src[p] * a + src[p + 4] * b + src[s] * c + src[s + 4] * d;
        G += src[p + 1] * a + src[p + 5] * b + src[s + 1] * c + src[s + 5] * d;
        B += src[p + 2] * a + src[p + 6] * b + src[s + 2] * c + src[s + 6] * d;
      }
      const n = paso * paso;
      out[o] = R / n; out[o + 1] = G / n; out[o + 2] = B / n; out[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return salida;
}

// Abre la foto del celu en un canvas (respeta la orientacion)
export function abrirFoto(file: File, lado = 3600): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const e = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * e);
      c.height = Math.round(img.naturalHeight * e);
      const ctx = c.getContext("2d", { willReadFrequently: true });
      URL.revokeObjectURL(url);
      if (!ctx) return reject(new Error("No se pudo abrir la foto"));
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la foto. Probá con JPG o PNG.")); };
    img.src = url;
  });
}

// JPG con la mayor calidad que entra en el limite de subida (4 MB)
export async function aArchivo(canvas: HTMLCanvasElement, nombre: string): Promise<File> {
  for (const calidad of [0.95, 0.9, 0.85, 0.78, 0.7, 0.6]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", calidad));
    if (blob && blob.size < 4_000_000) return new File([blob], nombre + ".jpg", { type: "image/jpeg" });
  }
  throw new Error("La foto es demasiado pesada");
}
