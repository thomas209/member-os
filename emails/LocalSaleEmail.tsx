import { Marco, Rotulo, Titulo, Bajada, Boton, Panel, Fila, Productos, nroPedido, pesos, type MailItem } from "./_base";

// Comprobante de una venta en el LOCAL (POS). Distinto al de la web: el cliente
// ya se llevo el producto, asi que no hay "lo estamos preparando", ni barra de
// estado del envio, ni costo de envio. Si suma la politica de cambios.
type LocalSaleEmailProps = {
  firstName: string;
  orderNumber: number;
  items: MailItem[];
  subtotal: number;
  discountAmount: number;
  total: number;
  pago: string; // ej. "Efectivo $100.000 + Tarjeta $60.000"
  receiptUrl: string;
  // Cupon personal para comprar en la web (lib/localWebCoupon). Si no viene, no se muestra.
  cupon?: { code: string; percent: number; vence: string; tiendaUrl: string };
};

export default function LocalSaleEmail({ firstName, orderNumber, items, subtotal, discountAmount, total, pago, receiptUrl, cupon }: LocalSaleEmailProps) {
  const venta = nroPedido(orderNumber);
  return (
    <Marco pedido={venta} preview={"Tu comprobante de compra en Member Club " + venta}>
      <Rotulo>Compra en el local · {venta}</Rotulo>
      <Titulo>¡Gracias por tu compra!</Titulo>
      <Bajada>
        {firstName ? "Hola " + firstName + ", g" : "G"}racias por pasar por Member Club. Te dejamos el comprobante de tu compra; guardalo por si necesitás hacer un cambio.
      </Bajada>

      <Rotulo style={{ margin: "0 0 14px 0" }}>Productos</Rotulo>
      <Productos items={items} />

      <Panel style={{ margin: "8px 0 12px 0" }}>
        {discountAmount > 0 && <Fila label="Subtotal" value={pesos(subtotal)} />}
        {discountAmount > 0 && <Fila label="Descuento" value={"-" + pesos(discountAmount)} />}
        <Fila label="Total pagado" value={pesos(total)} fuerte />
        <Fila label="Pago" value={pago} />
      </Panel>

      <Panel style={{ margin: "0 0 12px 0" }}>
        <Rotulo style={{ margin: "0 0 8px 0" }}>Cambios</Rotulo>
        <Bajada style={{ margin: 0 }}>
          Tenés 10 días desde la compra para cambiar, con el producto sin uso y con etiqueta. Traé este comprobante al local o escribinos por WhatsApp.
        </Bajada>
      </Panel>

      {cupon && (
        <Panel style={{ margin: "0 0 12px 0", border: "1px dashed #0A0A0A", backgroundColor: "#FFFFFF" }}>
          <Rotulo style={{ margin: "0 0 8px 0" }}>Tu próxima compra, desde casa</Rotulo>
          <Bajada style={{ margin: "0 0 12px 0" }}>
            Te regalamos {cupon.percent}% OFF para comprar en memberclubargentina.com. Envíos a todo el país.
          </Bajada>
          <div style={{ fontFamily: "monospace", fontSize: "22px", fontWeight: 700, letterSpacing: "0.12em", textAlign: "center", padding: "12px", backgroundColor: "#F4F4F5", borderRadius: "10px" }}>
            {cupon.code}
          </div>
          <Bajada style={{ margin: "10px 0 14px 0", fontSize: "12px" }}>
            Válido hasta el {cupon.vence}, un solo uso, con este email. No se suma con el descuento por transferencia.
          </Bajada>
          <Boton href={cupon.tiendaUrl}>Ir a la tienda</Boton>
        </Panel>
      )}

      <div style={{ height: "20px", lineHeight: "20px", fontSize: "1px" }}>&nbsp;</div>
      <Boton href={receiptUrl} claro={!!cupon}>Ver comprobante</Boton>
    </Marco>
  );
}
