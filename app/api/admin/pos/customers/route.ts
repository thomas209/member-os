import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

// Autocompletar cliente en la caja: busca por email, telefono o nombre.
// Solo devuelve lo necesario para cargar la venta (nombre, email, telefono).
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 3) return NextResponse.json({ customers: [] });
  const digitos = q.replace(/\D/g, "");
  const palabras = q.split(/\s+/).filter(Boolean).slice(0, 3);

  const customers = await prisma.customer.findMany({
    where: {
      OR: [
        { email: { contains: q, mode: "insensitive" } },
        ...(digitos.length >= 4 ? [{ phone: { contains: digitos.slice(-8) } }] : []),
        { AND: palabras.map((w) => ({ OR: [{ firstName: { contains: w, mode: "insensitive" as const } }, { lastName: { contains: w, mode: "insensitive" as const } }] })) },
      ],
    },
    select: { firstName: true, lastName: true, email: true, phone: true },
    orderBy: { updatedAt: "desc" },
    take: 5,
  });
  return NextResponse.json({ customers });
}
export const dynamic = "force-dynamic";
