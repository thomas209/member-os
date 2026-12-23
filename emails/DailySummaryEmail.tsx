import { Marco, Rotulo, Titulo, Bajada, Panel, Fila, Boton, pesos } from "./_base";
import type { DailySummary } from "@/lib/dailySummary";

// Mail interno para Tommy: como fue el dia en el local y en la web.
export default function DailySummaryEmail({ dia, r, panelUrl }: { dia: string; r: DailySummary; panelUrl: string }) {
  const nada = r.ventas === 0 && r.cajas.length === 0;
  return (
    <Marco preview={"Resumen del " + dia + ": " + pesos(Math.round(r.total)) + " en " + r.ventas + " ventas"}>
      <Rotulo>Resumen del día</Rotulo>
      <Titulo>{pesos(Math.round(r.total))}</Titulo>
      <Bajada>
        {dia.charAt(0).toUpperCase() + dia.slice(1)} · {r.ventas} {r.ventas === 1 ? "venta" : "ventas"}
        {nada ? ". No hubo movimiento." : ""}
      </Bajada>

      {r.cajaAbierta && (
        <Panel style={{ margin: "0 0 12px 0", backgroundColor: "#FEF3C7" }}>
          <Bajada style={{ margin: 0, fontSize: "14px" }}>⚠ La caja del local quedó abierta: nadie la cerró.</Bajada>
        </Panel>
      )}

      <Panel style={{ margin: "0 0 12px 0" }}>
        <Rotulo style={{ margin: "0 0 8px 0" }}>Local · {r.local.ventas} ventas</Rotulo>
        <Fila label="Efectivo" value={pesos(Math.round(r.local.EFECTIVO))} />
        <Fila label="Tarjeta" value={pesos(Math.round(r.local.TARJETA))} />
        <Fila label="Transferencia" value={pesos(Math.round(r.local.TRANSFERENCIA))} />
        {r.local.DOLARES > 0 && <Fila label="Dólares (en pesos)" value={pesos(Math.round(r.local.DOLARES))} />}
        <Fila label="Total local" value={pesos(Math.round(r.local.total))} fuerte />
        {r.porVendedora.map((v) => (
          <Fila key={v.nombre} label={v.nombre.split(" ")[0] + " (" + v.ventas + ")"} value={pesos(Math.round(v.total))} />
        ))}
      </Panel>

      <Panel style={{ margin: "0 0 12px 0" }}>
        <Rotulo style={{ margin: "0 0 8px 0" }}>Web · {r.web.ventas} pedidos</Rotulo>
        <Fila label="Mercado Pago" value={pesos(Math.round(r.web.MERCADOPAGO))} />
        <Fila label="Transferencia" value={pesos(Math.round(r.web.TRANSFERENCIA))} />
        <Fila label="Total web" value={pesos(Math.round(r.web.total))} fuerte />
      </Panel>

      {r.cajas.map((c, i) => (
        <Panel key={i} style={{ margin: "0 0 12px 0" }}>
          <Rotulo style={{ margin: "0 0 8px 0" }}>Cierre de caja{c.cerroPor ? " · " + c.cerroPor.split(" ")[0] : ""}</Rotulo>
          {c.esperado !== null && <Fila label="Efectivo esperado" value={pesos(Math.round(c.esperado))} />}
          {c.contado !== null && <Fila label="Contado" value={pesos(Math.round(c.contado))} />}
          {c.diferencia !== null && (
            <Fila label={c.diferencia === 0 ? "Diferencia ✓" : "Diferencia ⚠"} value={(c.diferencia > 0 ? "+" : "") + pesos(Math.round(c.diferencia))} fuerte />
          )}
          {c.motivo && <Fila label="Motivo" value={c.motivo} />}
          {c.fondo !== null && <Fila label="Fondo para mañana" value={pesos(Math.round(c.fondo))} />}
          {c.aRetirar !== null && <Fila label="A retirar" value={pesos(Math.round(c.aRetirar))} fuerte />}
          {c.posnetDif.map((p) => (
            <Fila key={p.tipo} label={"⚠ Posnet " + (p.tipo === "DEBITO" ? "débito" : p.tipo === "CREDITO_1" ? "crédito 1 pago" : "crédito 3 cuotas")} value={"sistema " + pesos(Math.round(p.sistema)) + " / posnet " + pesos(Math.round(p.posnet))} />
          ))}
          {c.transferenciasPendientes.length > 0 && (
            <Fila label="⚠ Transferencias sin verificar" value={c.transferenciasPendientes.map((t) => "#" + t.orderNumber + " " + pesos(Math.round(t.monto))).join(", ")} />
          )}
          {c.movimientos.map((m, j) => (
            <Fila key={j} label={(m.tipo === "INGRESO" ? "Ingreso" : m.tipo === "GASTO" ? "Gasto" : "Retiro") + ": " + m.motivo} value={(m.tipo === "INGRESO" ? "+" : "-") + pesos(Math.round(m.monto))} />
          ))}
        </Panel>
      ))}

      {r.topProductos.length > 0 && (
        <Panel style={{ margin: "0 0 12px 0" }}>
          <Rotulo style={{ margin: "0 0 8px 0" }}>Lo más vendido</Rotulo>
          {r.topProductos.map((p) => <Fila key={p.nombre} label={p.nombre} value={p.unidades + " u."} />)}
        </Panel>
      )}

      {r.restas.length > 0 && (
        <Panel style={{ margin: "0 0 12px 0", backgroundColor: "#FEF3C7" }}>
          <Rotulo style={{ margin: "0 0 8px 0" }}>Stock restado a mano</Rotulo>
          {r.restas.map((x, i) => <Fila key={i} label={x.detalle} value={x.quienMotivo} />)}
        </Panel>
      )}

      {r.agotados.length > 0 && (
        <Panel style={{ margin: "0 0 12px 0" }}>
          <Rotulo style={{ margin: "0 0 8px 0" }}>Se quedaron sin stock hoy</Rotulo>
          {r.agotados.map((a) => <Fila key={a} label={a} value="0" />)}
        </Panel>
      )}

      <div style={{ height: "16px", lineHeight: "16px", fontSize: "1px" }}>&nbsp;</div>
      <Boton href={panelUrl}>Abrir el panel</Boton>
    </Marco>
  );
}
