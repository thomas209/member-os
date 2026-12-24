import { NextRequest, NextResponse } from "next/server";
import { cierresParaExcel, claveDia, excelCaja, rangoDias } from "@/lib/excelCaja";

// Descarga en Excel un cierre (?id=...) o todos los de un rango (?desde=2026-12-14&hasta=2026-12-20).
// Fuera de /api/admin/pos a proposito: el middleware no deja entrar a las vendedoras.
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const rango = id ? null : rangoDias(searchParams.get("desde"), searchParams.get("hasta"));
    const cierres = id ? await cierresParaExcel({ id })
      : rango ? await cierresParaExcel({ closedAt: { gte: rango.inicio, lt: rango.fin } }) : [];
    if (cierres.length === 0) {
      return NextResponse.redirect(new URL("/admin/pos/cash-history?sin=1", request.url));
    }
    const nombre = rango && rango.desde !== rango.hasta ? rango.desde + "-al-" + rango.hasta : claveDia(cierres[0].closedAt!);
    return new NextResponse(await excelCaja(cierres), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="caja-member-club-${nombre}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error exportando la caja:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
export const maxDuration = 60; // baja las fotos de los productos
