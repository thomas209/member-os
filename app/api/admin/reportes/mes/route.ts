import { NextRequest, NextResponse } from "next/server";
import { rangoMes, ventasDelMes, medios } from "@/lib/resumenMes";

// Descarga las ventas de un mes para abrir en Excel: una fila por venta y el total abajo.
// Fuera de /api/admin/pos a proposito: el middleware no deja entrar a las vendedoras.
// Separado con punto y coma, que es lo que espera Excel en español.
const celda = (v: string) => {
  // Un nombre que empieza con = + - @ no puede ejecutarse como formula.
  const s = /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const monto = (n: number) => (Math.round(n * 100) / 100).toString().replace(".", ",");
const AR = "America/Argentina/Buenos_Aires";

export async function GET(request: NextRequest) {
  try {
    const r = rangoMes(new URL(request.url).searchParams.get("mes"));
    const ventas = await ventasDelMes(r);
    const suma = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, DOLARES: 0, MERCADOPAGO: 0, total: 0 };
    const filas = ventas.map((o) => {
      const m = medios(o), total = Number(o.total);
      suma.EFECTIVO += m.EFECTIVO; suma.TARJETA += m.TARJETA; suma.TRANSFERENCIA += m.TRANSFERENCIA; suma.DOLARES += m.DOLARES; suma.MERCADOPAGO += m.MERCADOPAGO; suma.total += total;
      return [
        o.createdAt.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: AR }),
        o.createdAt.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: AR }),
        String(o.orderNumber),
        o.channel === "POS" ? "Local" : "Web",
        celda([o.guestFirstName, o.guestLastName].filter(Boolean).join(" ")),
        celda(o.items.map((i) => i.quantity + " x " + i.productName + " (" + i.size + ")").join(", ")),
        monto(m.EFECTIVO), monto(m.TARJETA), monto(m.TRANSFERENCIA), monto(m.DOLARES), monto(m.MERCADOPAGO), monto(total),
      ].join(";");
    });
    const csv = "﻿" + [
      "Fecha;Hora;Venta;Canal;Cliente;Productos;Efectivo;Tarjeta;Transferencia;Dólares (en pesos);Mercado Pago;Total",
      ...filas,
      ["TOTAL", "", "", "", "", "", monto(suma.EFECTIVO), monto(suma.TARJETA), monto(suma.TRANSFERENCIA), monto(suma.DOLARES), monto(suma.MERCADOPAGO), monto(suma.total)].join(";"),
    ].join("\r\n");
    return new NextResponse(csv, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ventas-member-club-${r.clave}.csv"` },
    });
  } catch (error) {
    console.error("Error exportando el mes:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
