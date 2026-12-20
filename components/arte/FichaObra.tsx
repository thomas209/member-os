import Link from "next/link";
import QRCode from "qrcode";
import ProductGallery from "@/components/store/ProductGallery";
import FavHeart from "@/components/store/FavHeart";
import VisorObra from "@/components/arte/VisorObra";
import FotoObra from "@/components/arte/FotoObra";
import ComprarObra from "@/components/arte/ComprarObra";
import VerEnCasa from "@/components/arte/VerEnCasa";
import VerFigura3d from "@/components/arte/VerFigura3d";
import { figura3d } from "@/lib/figuras3d";
import { PROFUNDIDAD_CM, tiene3d, urlModelo, urlTextura } from "@/lib/arte3d";
import { CuadroCard, FiguraCard } from "@/components/arte/ObraCard";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/shipping";
import { PICKUP_POINTS, pickupsFor } from "@/lib/pickup";
import { DATOS_OBRA, pesos, type Obra } from "@/lib/arte";

// Ficha de un cuadro o una figura (reemplaza a la ficha de ropa y zapatillas).
export default async function FichaObra({ obra, otras, pickupLocation, url }: { obra: Obra; otras: Obra[]; pickupLocation: string; url: string }) {
  const datos: [string, string][] = [
    [obra.esCuadro ? "Edición" : "Tipo", obra.etiqueta],
    ...DATOS_OBRA.filter((d) => obra.datos[d]).map((d) => [d, obra.datos[d]!] as [string, string]),
  ];
  const en3d = tiene3d(obra)
    ? { medidas: obra.medidas, textura: urlTextura(obra), glb: urlModelo(obra, "glb"), usdz: urlModelo(obra, "usdz"), qr: await QRCode.toString(url + "?ver=3d", { type: "svg", margin: 0 }) }
    : null;
  const fig3d = obra.esCuadro ? null : figura3d(obra.slug);
  const qrFigura = fig3d ? await QRCode.toString(url + "?ver=3d", { type: "svg", margin: 0 }) : "";
  return (
    <div className="arte arte-ficha">
      <nav aria-label="Recorrido" className="arte-migas">
        <Link href="/">Inicio</Link><span aria-hidden="true">/</span>
        <Link href="/arte">Arte</Link><span aria-hidden="true">/</span>
        <span aria-current="page">{obra.nombre}</span>
      </nav>

      <div className="arte-ficha-grid">
        <div className="arte-ficha-foto">
          {obra.esCuadro ? <VisorObra obra={obra} />
            : obra.foto && obra.fotos.length === 1 ? (
              <div className="arte-visor arte-visor-figura"><FotoObra foto={obra.foto} alt={`${obra.nombre}, figura de ${obra.autor}`} sizes="(max-width: 767px) 100vw, 60vw" prioridad /></div>
            ) : <ProductGallery images={obra.fotos.map((u) => ({ url: u }))} productName={obra.nombre} />}
          <FavHeart slug={obra.slug} name={obra.nombre} brand={obra.marca} sizes={obra.variante ? [{ size: obra.variante.size, stock: obra.variante.stock }] : []} hideTag />
          {en3d && <VerEnCasa nombre={obra.nombre} profundidad={PROFUNDIDAD_CM} {...en3d} />}
          {fig3d && <VerFigura3d nombre={obra.nombre} alto={fig3d.alto} glb={fig3d.glb} usdz={fig3d.usdz} qr={qrFigura} />}
        </div>

        <div className="arte-info">
          <p className="arte-rotulo arte-autor">{obra.autor}</p>
          <h1 className="nombre-producto">{obra.nombre}</h1>
          <p className="precio arte-info-precio">{pesos(obra.precio)}</p>
          {obra.precioTransferencia && <p className="arte-dato">{pesos(obra.precioTransferencia)} pagando por transferencia</p>}
          <dl className="arte-datos">
            {datos.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
          {obra.texto && <p className="arte-texto">{obra.texto}</p>}
          <ComprarObra obra={obra} url={url} />
          <div className="arte-envio">
            <div>
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0A0A0A" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" /><path d="M15 18H9" /><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" /><circle cx="17" cy="18" r="2" /><circle cx="7" cy="18" r="2" /></svg>
              <p><strong>{obra.precio >= FREE_SHIPPING_THRESHOLD ? "Envío gratis a todo el país" : "Envío a todo el país"}</strong>Te lo mandamos a tu casa, estés donde estés.</p>
            </div>
            {pickupsFor([pickupLocation]).map((id) => (
              <div key={id}>
                <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0A0A0A" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></svg>
                <p><strong>{PICKUP_POINTS[id].label}</strong>{PICKUP_POINTS[id].address}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {otras.length > 0 && (
        <section className="arte-otras">
          <h2 className="arte-rotulo arte-titulo">{obra.esCuadro ? "Otras obras" : "Otras figuras"}</h2>
          {obra.esCuadro
            ? <div className="arte-otras-cuadros">{otras.slice(0, 2).map((o) => <CuadroCard key={o.id} obra={o} sizes="(max-width: 767px) 88vw, 45vw" />)}</div>
            : <div className="arte-figuras">{otras.slice(0, 4).map((o) => <FiguraCard key={o.id} obra={o} />)}</div>}
        </section>
      )}
    </div>
  );
}
