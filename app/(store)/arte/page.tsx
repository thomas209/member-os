import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { buildWhatsappLink } from "@/lib/whatsapp";
import { STORE_WHATSAPP_NUMBER } from "@/lib/bankDetails";
import { getObras } from "@/lib/arteDatos";
import { ARTISTA, urlFoto } from "@/lib/arte";
import FotoObra from "@/components/arte/FotoObra";
import { CuadroCard, FiguraCard } from "@/components/arte/ObraCard";

export const revalidate = 120;

const DESCRIPCION = `Cuadros originales de ${ARTISTA} y figuras de colección. Vistos en Member Club, Pinamar. Envíos a todo el país.`;

export async function generateMetadata(): Promise<Metadata> {
  const obras = await getObras();
  const portada = obras.find((o) => o.esCuadro && o.foto)?.foto;
  const title = `Arte | Cuadros de ${ARTISTA} y figuras de colección`;
  return {
    title,
    description: DESCRIPCION,
    alternates: { canonical: `${SITE_URL}/arte` },
    openGraph: {
      title, description: DESCRIPCION, url: `${SITE_URL}/arte`, siteName: "Member Club", locale: "es_AR", type: "website",
      images: portada ? [{ url: urlFoto(portada, 1280), alt: "Arte en Member Club" }] : undefined,
    },
  };
}

export default async function ArtePage() {
  const obras = await getObras();
  const cuadros = obras.filter((o) => o.esCuadro);
  const figuras = obras.filter((o) => !o.esCuadro);
  const portada = cuadros.find((o) => o.disponible && o.detalle) ?? cuadros.find((o) => o.detalle);
  const whatsapp = buildWhatsappLink(STORE_WHATSAPP_NUMBER, "Hola! Estuve viendo la sección Arte de la web y quería consultarles.");

  const listaLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Arte",
    url: `${SITE_URL}/arte`,
    description: DESCRIPCION,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: obras.map((o, i) => ({ "@type": "ListItem", position: i + 1, name: o.nombre, url: `${SITE_URL}/product/${o.slug}` })),
    },
  };

  return (
    <div className="arte">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listaLd) }} />

      <section className={"arte-hero" + (portada ? "" : " arte-hero-sin")}>
        {portada?.detalle && (
          <FotoObra foto={portada.detalle} alt={`Detalle de ${portada.nombre}, de ${portada.autor}`} sizes="(max-width: 767px) 220vw, 100vw" prioridad />
        )}
        <div className="arte-hero-cartel">
          <h1>Arte</h1>
          <p>Cuadros originales de {ARTISTA} y figuras de colección.</p>
        </div>
      </section>

      {cuadros.length > 0 && (
        <section className="arte-seccion" id="cuadros">
          <h2 className="arte-rotulo arte-titulo">Cuadros <span>({cuadros.length})</span></h2>
          <div className="arte-muro">
            {cuadros.map((o) => <CuadroCard key={o.id} obra={o} sizes="(max-width: 767px) 88vw, 50vw" />)}
          </div>
        </section>
      )}

      {figuras.length > 0 && (
        <section className="arte-seccion arte-seccion-figuras" id="figuras">
          <h2 className="arte-rotulo arte-titulo">Figuras de colección <span>({figuras.length})</span></h2>
          <div className="arte-figuras">
            {figuras.map((o) => <FiguraCard key={o.id} obra={o} />)}
          </div>
        </section>
      )}

      <section className="arte-contacto">
        <div>
          <h2>¿Te quedaste mirando alguna?</h2>
          <p>Escribinos y te contamos medidas, envío y formas de pago.</p>
        </div>
        <a href={whatsapp} target="_blank" rel="noopener noreferrer">Consultar por WhatsApp</a>
      </section>
    </div>
  );
}
