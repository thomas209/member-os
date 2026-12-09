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
};

export default function LocalSaleEmail({ firstName, orderNumber, items, subtotal, discountAmount, total, pago, receiptUrl }: LocalSaleEmailProps) {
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

      <div style={{ height: "20px", lineHeight: "20px", fontSize: "1px" }}>&nbsp;</div>
      <Boton href={receiptUrl}>Ver comprobante</Boton>
    </Marco>
  );
}
