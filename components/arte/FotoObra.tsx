import { srcSetFoto, urlFoto, type FotoArte } from "@/lib/arte";

// Foto de una obra. No usa next/image porque el enderezado tiene que aplicarse
// antes de achicar (el loader general achica primero y se perdia calidad).
export default function FotoObra({ foto, alt, sizes, prioridad, className, style }: {
  foto: FotoArte; alt: string; sizes: string; prioridad?: boolean; className?: string; style?: React.CSSProperties;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={urlFoto(foto, 1280)}
      srcSet={srcSetFoto(foto)}
      sizes={sizes}
      alt={alt}
      loading={prioridad ? "eager" : "lazy"}
      fetchPriority={prioridad ? "high" : undefined}
      decoding="async"
      className={className}
      style={foto.proporcion ? { aspectRatio: String(foto.proporcion), ...style } : style}
    />
  );
}
