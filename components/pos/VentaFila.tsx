import cloudinaryLoader from "@/lib/cloudinary-loader";

// Una venta en "Ventas del turno": foto, cliente, que se llevo, hora y pago.
// La usan la caja (ventas del turno abierto) y el detalle de cada cierre.

export type VentaItem = { name: string; size: string; quantity: number; image: string | null };

// Campos a pedir en la base para poder mostrar la fila.
export const VENTA_ITEMS_SELECT = {
  select: {
    productName: true,
    size: true,
    quantity: true,
    product: { select: { images: { select: { url: true }, orderBy: [{ isPrimary: "desc" as const }, { sortOrder: "asc" as const }], take: 1 } } },
  },
};
export const ventaItems = (items: { productName: string; size: string; quantity: number; product: { images: { url: string }[] } }[]): VentaItem[] =>
  items.map((i) => ({ name: i.productName, size: i.size, quantity: i.quantity, image: i.product.images[0]?.url ?? null }));
export const nombreCliente = (o: { guestFirstName: string | null; guestLastName: string | null }) =>
  [o.guestFirstName, o.guestLastName].filter(Boolean).join(" ");

export default function VentaFila({ id, orderNumber, customer, items, detalle, total, voided, linkLabel = "Ver", padding = "12px 0", nota }: {
  id: string; orderNumber: number; customer: string; items: VentaItem[]; detalle: string; total: number; voided: boolean; linkLabel?: string; padding?: string; nota?: string | null;
}) {
  const foto = items.find((i) => i.image)?.image;
  const unidades = items.reduce((a, i) => a + i.quantity, 0);
  const tachado = voided ? "line-through" : "none";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "12px", padding, borderBottom: "1px solid #F4F4F4", opacity: voided ? 0.5 : 1 }}>
      <div style={{ position: "relative", width: "56px", height: "56px", flexShrink: 0, backgroundColor: "#F4F4F4" }}>
        {foto && <img src={cloudinaryLoader({ src: foto, width: 160 })} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
        {unidades > 1 && (
          <span style={{ position: "absolute", right: 0, bottom: 0, backgroundColor: "#0A0A0A", color: "white", fontSize: "11px", fontWeight: 700, padding: "2px 5px" }}>×{unidades}</span>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: "14px", fontWeight: 600, overflowWrap: "anywhere" }}>
          <span style={{ textDecoration: tachado }}>{customer || "Cliente sin nombre"}</span>
          {voided && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: 700, color: "#DC2626" }}>ANULADA</span>}
        </p>
        {items.map((i, n) => (
          <p key={n} style={{ fontSize: "12px", color: "#525252" }}>{i.quantity > 1 ? i.quantity + " × " : ""}{i.name} · talle {i.size}</p>
        ))}
        <p style={{ fontSize: "11px", color: "#737373", marginTop: "2px" }}>#{orderNumber} · {detalle}</p>
        {nota && <p style={{ fontSize: "12px", marginTop: "4px", padding: "6px 8px", backgroundColor: "#F4F4F4", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{nota}</p>}
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <p style={{ fontSize: "14px", fontWeight: 700, textDecoration: tachado }}>${total.toLocaleString("es-AR")}</p>
        <a href={"/admin/pos/receipt/" + id} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", padding: "6px 0 0", fontSize: "12px", fontWeight: 600, color: "#0A0A0A", textDecoration: "underline" }}>
          {linkLabel}
        </a>
      </div>
    </div>
  );
}
