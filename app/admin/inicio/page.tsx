export const dynamic = "force-dynamic";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { rangoDiaAR } from "@/lib/dailySummary";
import { COUNTED_ORDER_STATUSES } from "@/lib/customerCrm";
import { esDeOtroDia } from "@/lib/diaAR";

// Inicio: lo primero que se ve al entrar al panel. Lo de hoy y lo que hay que hacer,
// cada cosa con un link directo para resolverla.
const $ = (n: number) => "$" + Math.round(n).toLocaleString("es-AR");
const hora = (d: Date) => d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });
const fecha = (d: Date) => d.toLocaleDateString("es-AR", { day: "numeric", month: "short", timeZone: "America/Argentina/Buenos_Aires" });

export default async function InicioPage() {
  const { inicio, fin, etiqueta } = rangoDiaAR(new Date());

  const [ventasHoy, caja, ultimoCierre, aDespachar, aDespacharN, transferencias, transferenciasN, sinPrecioN, stockBajo, stockBajoN, paraPublicarN] = await Promise.all([
    prisma.order.findMany({ where: { createdAt: { gte: inicio, lt: fin }, status: { in: [...COUNTED_ORDER_STATUSES] } }, select: { channel: true, total: true } }),
    prisma.cashRegisterSession.findFirst({ where: { status: "OPEN" }, orderBy: { openedAt: "desc" }, select: { openedAt: true, openedBy: { select: { firstName: true } } } }),
    prisma.cashRegisterSession.findFirst({ where: { status: "CLOSED" }, orderBy: { closedAt: "desc" }, select: { id: true, closedAt: true, closingDifference: true, closedByName: true } }),
    prisma.order.findMany({
      where: { channel: "ONLINE", status: { in: ["PAID", "PROCESSING"] } },
      select: { id: true, orderNumber: true, status: true, total: true, createdAt: true, guestFirstName: true, guestLastName: true },
      orderBy: { createdAt: "asc" }, take: 6,
    }),
    prisma.order.count({ where: { channel: "ONLINE", status: { in: ["PAID", "PROCESSING"] } } }),
    prisma.order.findMany({
      where: { channel: "ONLINE", paymentMethod: "TRANSFERENCIA", status: "PENDING" },
      select: { id: true, orderNumber: true, total: true, createdAt: true, guestFirstName: true, guestLastName: true },
      orderBy: { createdAt: "asc" }, take: 6,
    }),
    prisma.order.count({ where: { channel: "ONLINE", paymentMethod: "TRANSFERENCIA", status: "PENDING" } }),
    prisma.product.count({ where: { deletedAt: null, isActive: false, isEncargo: false, price: { lte: 0 } } }),
    prisma.productVariant.findMany({
      where: { stock: 1, product: { deletedAt: null } },
      select: { size: true, product: { select: { id: true, name: true } } },
      orderBy: { updatedAt: "desc" }, take: 8,
    }),
    prisma.productVariant.count({ where: { stock: 1, product: { deletedAt: null } } }),
    prisma.product.count({ where: { deletedAt: null, isActive: false, isEncargo: false } }),
  ]);

  const local = ventasHoy.filter((o) => o.channel === "POS");
  const web = ventasHoy.filter((o) => o.channel !== "POS");
  const total = (xs: { total: unknown }[]) => xs.reduce((a, o) => a + Number(o.total), 0);
  const nombre = (o: { guestFirstName: string | null; guestLastName: string | null }) => [o.guestFirstName, o.guestLastName].filter(Boolean).join(" ") || "Sin nombre";
  const pendientes = aDespacharN + transferenciasN + (paraPublicarN > 0 ? 1 : 0);

  const card: React.CSSProperties = { backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "16px", padding: "18px 20px" };
  const kicker: React.CSSProperties = { fontSize: "11px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#737373", marginBottom: "8px" };
  const fila: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: "10px", padding: "10px 0", borderTop: "1px solid #F4F4F4", fontSize: "13px", textDecoration: "none", color: "#0A0A0A" };
  const boton: React.CSSProperties = { display: "inline-block", marginTop: "10px", fontSize: "12px", fontWeight: 600, color: "#0A0A0A" };

  return (
    <div style={{ padding: "28px 24px 48px", maxWidth: "1100px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: 700, letterSpacing: "-0.02em" }}>Hoy</h1>
      <p style={{ fontSize: "13px", color: "#737373", marginBottom: "20px" }}>
        {etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1)} · {pendientes === 0 ? "nada pendiente 🎉" : pendientes + (pendientes === 1 ? " cosa para resolver" : " cosas para resolver")}
      </p>

      {/* Ventas de hoy + caja */}
      <div className="ini-grid">
        <div style={card}>
          <p style={kicker}>Vendido hoy</p>
          <p style={{ fontSize: "30px", fontWeight: 700, letterSpacing: "-0.02em" }}>{$(total(ventasHoy))}</p>
          <p style={{ fontSize: "13px", color: "#525252", marginTop: "4px" }}>
            Local {$(total(local))} ({local.length}) · Web {$(total(web))} ({web.length})
          </p>
        </div>
        <div style={card}>
          <p style={kicker}>Caja del local</p>
          {caja ? (
            <>
              <p style={{ fontSize: "18px", fontWeight: 700, color: "#16A34A" }}>● Abierta</p>
              <p style={{ fontSize: "13px", color: "#525252", marginTop: "4px" }}>Desde {esDeOtroDia(caja.openedAt) ? "el " + fecha(caja.openedAt) + " a las" : "las"} {hora(caja.openedAt)} · {caja.openedBy.firstName}</p>
              {esDeOtroDia(caja.openedAt) && <p style={{ fontSize: "13px", fontWeight: 600, marginTop: "6px" }}>Quedó abierta de otro día: conviene cerrarla.</p>}
            </>
          ) : (
            <>
              <p style={{ fontSize: "18px", fontWeight: 700, color: "#737373" }}>Cerrada</p>
              {ultimoCierre?.closedAt && (
                <p style={{ fontSize: "13px", color: "#525252", marginTop: "4px" }}>
                  Último cierre {fecha(ultimoCierre.closedAt)} {hora(ultimoCierre.closedAt)}
                  {ultimoCierre.closingDifference !== null && Math.abs(Number(ultimoCierre.closingDifference)) >= 1
                    ? <span style={{ color: "#DC2626", fontWeight: 600 }}> · dif. {$(Number(ultimoCierre.closingDifference))}</span>
                    : " · cuadró ✓"}
                </p>
              )}
            </>
          )}
          <Link href="/admin/pos" style={boton}>Ir a la caja →</Link>
        </div>
      </div>

      <h2 style={{ fontSize: "15px", fontWeight: 700, margin: "28px 0 12px" }}>Para resolver</h2>
      <div className="ini-grid">
        {/* Pedidos web para preparar / despachar */}
        <div style={card}>
          <p style={kicker}>Pedidos web para despachar · {aDespacharN}</p>
          {aDespacharN === 0 ? (
            <p style={{ fontSize: "13px", color: "#A3A3A3" }}>Ninguno ✓</p>
          ) : (
            aDespachar.map((o) => (
              <Link key={o.id} href={"/admin/orders/" + o.id} style={fila}>
                <span>#{o.orderNumber} · {nombre(o)} <span style={{ color: "#737373" }}>· {o.status === "PAID" ? "pagado" : "preparando"} · {fecha(o.createdAt)}</span></span>
                <b>{$(Number(o.total))}</b>
              </Link>
            ))
          )}
          {aDespacharN > aDespachar.length && <Link href="/admin/orders?channel=ONLINE" style={boton}>Ver los {aDespacharN} →</Link>}
        </div>

        {/* Transferencias para confirmar */}
        <div style={card}>
          <p style={kicker}>Transferencias para confirmar · {transferenciasN}</p>
          {transferenciasN === 0 ? (
            <p style={{ fontSize: "13px", color: "#A3A3A3" }}>Ninguna ✓</p>
          ) : (
            transferencias.map((o) => (
              <Link key={o.id} href={"/admin/orders/" + o.id} style={fila}>
                <span>#{o.orderNumber} · {nombre(o)} <span style={{ color: "#737373" }}>· {fecha(o.createdAt)}</span></span>
                <b>{$(Number(o.total))}</b>
              </Link>
            ))
          )}
          <p style={{ fontSize: "12px", color: "#737373", marginTop: "8px" }}>Si la plata ya entró, abrí el pedido y tocá “Confirmar transferencia”.</p>
        </div>

        {/* Stock bajo */}
        <div style={card}>
          <p style={kicker}>Última unidad · {stockBajoN} talles</p>
          {stockBajoN === 0 ? (
            <p style={{ fontSize: "13px", color: "#A3A3A3" }}>Ninguno</p>
          ) : (
            stockBajo.map((v, i) => (
              <Link key={i} href={"/admin/products/" + v.product.id + "/edit"} style={fila}>
                <span>{v.product.name}</span>
                <span style={{ color: "#D97706", fontWeight: 600, whiteSpace: "nowrap" }}>talle {v.size}</span>
              </Link>
            ))
          )}
          <Link href="/admin/stock" style={boton}>Ver stock →</Link>
        </div>

        {/* Para publicar: en el local, esperando foto de estudio */}
        <div style={card}>
          <p style={kicker}>Para publicar en la web · {paraPublicarN}</p>
          <p style={{ fontSize: "13px", color: paraPublicarN ? "#525252" : "#A3A3A3" }}>
            {paraPublicarN
              ? "Están en el local y esperan la foto de estudio." + (sinPrecioN ? ` ${sinPrecioN} además no tienen precio.` : "")
              : "Todo lo del local ya está en la web ✓"}
          </p>
          {paraPublicarN > 0 && <Link href="/admin/publicar" style={boton}>Publicarlos →</Link>}
        </div>
      </div>

      <style>{`
        .ini-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
        @media (max-width: 768px) { .ini-grid { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
