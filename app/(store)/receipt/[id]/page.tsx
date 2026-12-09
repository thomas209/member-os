export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import PrintButton from "@/components/pos/PrintButton";
import ReceiptTicket from "@/components/pos/ReceiptTicket";
import { STORE_INFO } from "@/lib/storeInfo";
import { buildWhatsappLink } from "@/lib/whatsapp";

// El comprobante es publico (cualquiera con el link): no se muestra el telefono
// y el email va enmascarado, por si el cliente lo reenvia.
function enmascararEmail(email: string | null) {
  if (!email || !email.includes("@")) return null;
  const [user, dominio] = email.split("@");
  return user.slice(0, 2) + "***@" + dominio;
}

const SITE_URL = process.env.NEXT_PUBLIC_URL || "https://www.memberclubargentina.com";

async function getOrder(id: string) {
  return prisma.order.findUnique({
    where: { id },
    include: {
      items: {
        include: {
          product: { include: { images: { orderBy: { isPrimary: "desc" }, take: 1 } } },
        },
      },
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const order = await getOrder(id);

  if (!order) {
    return { title: "Comprobante no encontrado" };
  }

  const total = Number(order.total).toLocaleString("es-AR");
  const title = `Comprobante de compra #${order.orderNumber} | Member Club`;
  const description = `Compra confirmada por $${total} en Member Club.`;
  const url = `${SITE_URL}/receipt/${order.id}`;

  // La imagen de la preview la genera opengraph-image.tsx (Next.js la inyecta sola).
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      siteName: "Member Club",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function PublicReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const order = await getOrder(id);

  if (!order) notFound();

  const ticketData = {
    orderNumber: order.orderNumber,
    createdAt: order.createdAt,
    paymentMethod: order.paymentMethod,
    paymentSplit: order.paymentSplit,
    subtotal: Number(order.subtotal),
    discountAmount: Number(order.discountAmount),
    shippingCost: Number(order.shippingCost),
    total: Number(order.total),
    couponCode: order.couponCode,
    status: order.status,
    guestFirstName: order.guestFirstName,
    guestLastName: order.guestLastName,
    guestPhone: null,
    guestEmail: enmascararEmail(order.guestEmail),
    items: order.items.map((i) => ({
      id: i.id,
      productName: i.productName,
      size: i.size,
      unitPrice: Number(i.unitPrice),
      quantity: i.quantity,
      image: i.product.images[0]?.url ?? null,
      description: i.product.description,
    })),
  };

  return (
    <div style={{ padding: "56px 24px", backgroundColor: "#FAFAFA", minHeight: "70vh" }}>
      <div style={{ maxWidth: "380px", margin: "0 auto" }}>
        <div className="no-print" style={{ textAlign: "center", marginBottom: "24px" }}>
          <p style={{ fontSize: "12px", color: "#A3A3A3", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "6px" }}>
            Comprobante de compra
          </p>
          <h1 style={{ fontFamily: "Georgia, serif", fontWeight: "400", fontSize: "26px", color: "#0A0A0A" }}>
            Tu compra en Member Club
          </h1>
        </div>

        <ReceiptTicket order={ticketData} />

        {/* Cambios + contacto: lo primero que busca alguien que recien compro */}
        <div className="no-print" style={{ backgroundColor: "white", border: "1px solid #E8E8E8", padding: "18px 20px", marginTop: "16px", fontSize: "13px", lineHeight: 1.6, color: "#404040" }}>
          <p style={{ fontSize: "11px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#0A0A0A", marginBottom: "6px" }}>Cambios</p>
          <p>
            Tenés 10 días desde la compra para cambiar, con el producto sin uso y con etiqueta.{" "}
            {order.channel === "POS"
              ? "Traé este comprobante al local o escribinos por WhatsApp."
              : "Escribinos por WhatsApp y lo coordinamos (el envío del cambio corre por tu cuenta)."}
          </p>
          <p style={{ fontSize: "11px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#0A0A0A", margin: "14px 0 6px" }}>Local</p>
          <p>{STORE_INFO.direccion}</p>
          <p style={{ color: "#737373" }}>
            Temporada ({STORE_INFO.temporada.desde} al {STORE_INFO.temporada.hasta}): {STORE_INFO.temporada.dias.toLowerCase()}, {STORE_INFO.temporada.horario}
            <br />
            Resto del año: {STORE_INFO.restoDelAnio.dias.toLowerCase()}, {STORE_INFO.restoDelAnio.horario}
          </p>
          <div style={{ display: "flex", gap: "16px", marginTop: "12px" }}>
            <a
              href={buildWhatsappLink(STORE_INFO.telefono, "Hola! Tengo una consulta sobre mi compra #" + order.orderNumber + ".")}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "#0A0A0A", fontWeight: 600, textDecoration: "underline" }}
            >
              WhatsApp
            </a>
            <a
              href={"https://instagram.com/" + STORE_INFO.instagram.replace("@", "")}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "#0A0A0A", fontWeight: 600, textDecoration: "underline" }}
            >
              Instagram {STORE_INFO.instagram}
            </a>
          </div>
        </div>

        <div className="no-print" style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "20px" }}>
          <a
            href="/catalog"
            style={{
              display: "block",
              width: "100%",
              boxSizing: "border-box",
              textAlign: "center",
              padding: "16px",
              fontSize: "13px",
              fontWeight: 600,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              backgroundColor: "#0A0A0A",
              color: "white",
              borderRadius: 0,
              textDecoration: "none",
            }}
          >
            Seguir viendo el catálogo
          </a>
          <PrintButton variant="store" />
        </div>
      </div>

      <style>{`
        @media print {
          body * { visibility: hidden; }
          .receipt-ticket, .receipt-ticket * { visibility: visible; }
          .receipt-ticket { position: absolute; top: 0; left: 0; width: 100%; }
          .no-print { display: none !important; }
        }
      `}</style>
    </div>
  );
}
