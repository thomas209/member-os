import Link from "next/link";
import FavHeart from "@/components/store/FavHeart";
import FotoObra from "@/components/arte/FotoObra";
import { pesos, type Obra } from "@/lib/arte";

const talles = (o: Obra) => (o.variante ? [{ size: o.variante.size, stock: o.variante.stock }] : []);

// Cuadro colgado en una "pared" gris, con su cartela abajo.
export function CuadroCard({ obra, sizes, className = "" }: { obra: Obra; sizes: string; className?: string }) {
  const linea1 = [obra.datos["Técnica"], obra.datos["Año"]].filter(Boolean).join(", ");
  return (
    <article className={"arte-obra " + className}>
      <div className="arte-pared">
        <Link href={"/product/" + obra.slug} tabIndex={-1} aria-hidden="true" className="arte-pared-link">
          {obra.foto && <FotoObra foto={obra.foto} alt="" sizes={sizes} className="arte-cuadro" />}
        </Link>
        <FavHeart slug={obra.slug} name={obra.nombre} brand={obra.marca} sizes={talles(obra)} hideTag />
      </div>
      <div className="arte-cartela">
        <div className="arte-cartela-izq">
          <p className="arte-rotulo arte-autor">{obra.autor}</p>
          <h3 className="nombre-producto arte-nombre"><Link href={"/product/" + obra.slug}>{obra.nombre}</Link></h3>
          {(linea1 || obra.datos.Medidas) && (
            <p className="arte-dato">{linea1}{linea1 && obra.datos.Medidas && <br />}{obra.datos.Medidas}</p>
          )}
        </div>
        <div className="arte-cartela-der">
          <p className="precio arte-precio">{obra.disponible ? pesos(obra.precio) : "Vendida"}</p>
          <p className="arte-dato">{obra.etiqueta}</p>
        </div>
      </div>
    </article>
  );
}

export function FiguraCard({ obra }: { obra: Obra }) {
  return (
    <article className="arte-figura">
      <div className="arte-figura-foto">
        <Link href={"/product/" + obra.slug} tabIndex={-1} aria-hidden="true">
          {obra.foto && <FotoObra foto={obra.foto} alt="" sizes="(max-width: 767px) 50vw, 33vw" />}
        </Link>
        <FavHeart slug={obra.slug} name={obra.nombre} brand={obra.marca} sizes={talles(obra)} hideTag />
      </div>
      <p className="arte-rotulo arte-autor">{obra.autor}</p>
      <h3 className="nombre-producto arte-nombre-figura"><Link href={"/product/" + obra.slug}>{obra.nombre}</Link></h3>
      <p className="precio arte-precio-figura">{obra.disponible ? pesos(obra.precio) : "Vendida"}</p>
      <p className="arte-dato">{obra.etiqueta}</p>
    </article>
  );
}
