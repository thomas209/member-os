import Link from "next/link";
import { STORE_INFO } from "@/lib/storeInfo";
import { buildWhatsappLink } from "@/lib/whatsapp";
import { STORE_WHATSAPP_NUMBER } from "@/lib/bankDetails";

// Pie de la tienda: contacto, local, ayuda y pagos. Es lo que mira alguien que
// no conoce la marca antes de pagar (y suma para el SEO local de Pinamar).
const titulo: React.CSSProperties = { fontSize: "11px", fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "#0A0A0A", marginBottom: "12px" };
const texto: React.CSSProperties = { fontSize: "13px", color: "#737373", lineHeight: 1.7 };
const link: React.CSSProperties = { ...texto, display: "block", textDecoration: "none" };

export default function StoreFooter() {
  const s = STORE_INFO;
  return (
    <footer style={{ backgroundColor: "#FAFAFA", borderTop: "1px solid #E8E8E8", padding: "48px 24px 32px" }}>
      <div className="store-footer-grid" style={{ maxWidth: "1440px", margin: "0 auto" }}>
        <div>
          <p style={titulo}>Member Club</p>
          <p style={texto}>Zapatillas y streetwear. Local en Pinamar y envíos a todo el país.</p>
          <div style={{ display: "flex", gap: "16px", marginTop: "12px" }}>
            <a href={"https://instagram.com/" + s.instagram.replace("@", "")} target="_blank" rel="noopener noreferrer" className="hover-fade" style={{ ...texto, color: "#0A0A0A", fontWeight: 600 }}>Instagram</a>
            <a href={buildWhatsappLink(STORE_WHATSAPP_NUMBER, "Hola! Tengo una consulta.")} target="_blank" rel="noopener noreferrer" className="hover-fade" style={{ ...texto, color: "#0A0A0A", fontWeight: 600 }}>WhatsApp</a>
          </div>
        </div>

        <div>
          <p style={titulo}>Local</p>
          <Link href="/stores" className="hover-fade" style={link}>{s.direccion}</Link>
          <p style={texto}>Temporada ({s.temporada.desde} al {s.temporada.hasta}): {s.temporada.dias.toLowerCase()}, {s.temporada.horario}</p>
          <p style={texto}>Resto del año: {s.restoDelAnio.dias.toLowerCase()}, {s.restoDelAnio.horario}</p>
        </div>

        <div>
          <p style={titulo}>Ayuda</p>
          <Link href="/cambios" className="hover-fade" style={link}>Cambios, devoluciones y envíos</Link>
          <Link href="/cuenta" className="hover-fade" style={link}>Mi cuenta y mis pedidos</Link>
          <Link href="/privacidad" className="hover-fade" style={link}>Política de privacidad</Link>
        </div>

        <div>
          <p style={titulo}>Pagos y envíos</p>
          <p style={texto}>{s.pagos}.</p>
          <p style={texto}>Envío gratis desde {s.envioGratisDesde}.</p>
        </div>
      </div>
      <p style={{ maxWidth: "1440px", margin: "32px auto 0", fontSize: "12px", color: "#A3A3A3" }}>© {new Date().getFullYear()} Member Club. Todos los derechos reservados.</p>
    </footer>
  );
}
