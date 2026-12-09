import type { Metadata } from "next";
import { STORE_INFO } from "@/lib/storeInfo";

const SITE_URL = process.env.NEXT_PUBLIC_URL || "https://www.memberclubargentina.com";

export const metadata: Metadata = {
  title: "Cambios, devoluciones y envíos",
  description: "Cómo hacer un cambio o devolución en Member Club, costos y tiempos de envío.",
  alternates: { canonical: `${SITE_URL}/cambios` },
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-base font-semibold text-[#0A0A0A] mb-2">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export default function CambiosPage() {
  const s = STORE_INFO;
  return (
    <div className="max-w-[760px] mx-auto px-4 py-6 md:px-12 md:py-12">
      <h1 className="text-2xl md:text-4xl font-bold tracking-tight mb-10">Cambios, devoluciones y envíos</h1>

      <div className="text-sm text-neutral-600 leading-relaxed">
        <Section title="Cambios">
          <p>Tenés 10 días desde la compra para hacer un cambio. El producto tiene que estar sin uso y con su etiqueta.</p>
          <p>
            <strong>Si compraste en el local:</strong> traé el comprobante (te llega por mail o lo podés mostrar desde el link) a {s.direccion}.
          </p>
          <p>
            <strong>Si compraste online:</strong> escribinos por WhatsApp o Instagram ({s.instagram}) con tu número de pedido y lo coordinamos:
            podés cambiarlo en el local o en nuestro punto de retiro en Recoleta (CABA), o mandarlo por envío. El costo del envío del cambio corre por tu cuenta.
          </p>
        </Section>

        <Section title="Devoluciones">
          <p>
            Si compraste online y te arrepentiste, escribinos dentro de los 10 días de haber recibido el producto, sin uso y con etiqueta,
            y te explicamos cómo devolverlo.
          </p>
        </Section>

        <Section title="Envíos">
          <p>Enviamos a todo el país. Envío gratis en compras desde {s.envioGratisDesde}.</p>
          {s.tiemposEnvio.map((t) => (
            <p key={t.zona}>
              <strong>{t.zona}:</strong> {t.plazo}
            </p>
          ))}
          <p>Cuando despachamos tu pedido te llega un mail con el seguimiento.</p>
        </Section>

        <Section title="Medios de pago">
          <p>{s.pagos}.</p>
        </Section>
      </div>
    </div>
  );
}
