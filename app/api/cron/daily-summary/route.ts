import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { rangoDiaAR, buildDailySummary } from "@/lib/dailySummary";
import { sendDailySummaryEmail } from "@/lib/email";

// Cron de Vercel (vercel.json) a las 00:00 de Argentina: manda el resumen del dia
// que termino a los admins activos (o a DAILY_SUMMARY_TO si esta configurado).
// Para probarlo a mano: /api/cron/daily-summary?dia=hoy (con el header del CRON_SECRET).
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get("authorization") !== "Bearer " + cronSecret) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const hoy = request.nextUrl.searchParams.get("dia") === "hoy";
    // Corre a las ~00-01 hs AR: se resume el dia anterior (restando 2 hs cae en ese dia).
    const ref = hoy ? new Date() : new Date(Date.now() - 2 * 60 * 60 * 1000);
    const { inicio, fin, etiqueta } = rangoDiaAR(ref);
    const r = await buildDailySummary(inicio, fin);

    const destinatarios = process.env.DAILY_SUMMARY_TO
      ? process.env.DAILY_SUMMARY_TO.split(",").map((e) => e.trim()).filter(Boolean)
      : (await prisma.adminUser.findMany({ where: { isActive: true, role: { in: ["SUPER_ADMIN", "ADMIN", "OPERATOR"] } }, select: { email: true } })).map((u) => u.email);

    if (!destinatarios.length) return NextResponse.json({ ok: true, sent: 0 });
    const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";
    await sendDailySummaryEmail({ to: destinatarios, dia: etiqueta, r, panelUrl: baseUrl + "/admin/pos/cash-history" });
    return NextResponse.json({ ok: true, sent: destinatarios.length, total: r.total, ventas: r.ventas });
  } catch (error) {
    console.error("Error en el resumen diario:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
export const maxDuration = 60;
