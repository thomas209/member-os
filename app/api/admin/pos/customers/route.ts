import { NextResponse, NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Fila = { id: string | null; firstName: string | null; lastName: string | null; email: string | null; phone: string | null };

// Buscador de clientes de la caja: por nombre, telefono o email.
// Compara sin acentos ni mayusculas, y los telefonos solo por sus numeros (2254 40-1234 = 2254401234).
// Suma a quienes ya compraron en el local sin dejar mail: no tienen ficha de cliente
// (la ficha se guarda por mail), pero asi se los encuentra igual.
const sinAcentos = (col: Prisma.Sql) => Prisma.sql`translate(lower(coalesce(${col}, '')), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')`;
const like = (s: string) => "%" + s.replace(/[\\%_]/g, "\\$&") + "%";

function filtro(q: string, c: { nombre: Prisma.Sql; email: Prisma.Sql; phone: Prisma.Sql }) {
  const palabras = q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).filter(Boolean).slice(0, 4);
  const digitos = q.replace(/\D/g, "");
  const o: Prisma.Sql[] = [
    Prisma.join(palabras.map((w) => Prisma.sql`${sinAcentos(c.nombre)} LIKE ${like(w)}`), " AND "),
    Prisma.sql`lower(coalesce(${c.email}, '')) LIKE ${like(q.toLowerCase())}`,
  ];
  if (digitos.length >= 4) o.push(Prisma.sql`regexp_replace(coalesce(${c.phone}, ''), '[^0-9]', '', 'g') LIKE ${like(digitos.slice(-8))}`);
  return Prisma.join(o.map((x) => Prisma.sql`(${x})`), " OR ");
}

export async function GET(request: NextRequest) {
  try {
    const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
    if (q.length < 2) return NextResponse.json({ customers: [] });

    const [fichas, sinFicha] = await Promise.all([
      prisma.$queryRaw<Fila[]>`
        SELECT id, "firstName", "lastName", email, phone FROM "Customer"
        WHERE ${filtro(q, { nombre: Prisma.sql`"firstName" || ' ' || "lastName"`, email: Prisma.sql`email`, phone: Prisma.sql`phone` })}
        ORDER BY "updatedAt" DESC LIMIT 6`,
      prisma.$queryRaw<Fila[]>`
        SELECT NULL AS id, "guestFirstName" AS "firstName", "guestLastName" AS "lastName", NULL AS email, "guestPhone" AS phone
        FROM "Order"
        WHERE channel = 'POS' AND status <> 'CANCELLED' AND "customerId" IS NULL AND "guestFirstName" IS NOT NULL
          AND (${filtro(q, { nombre: Prisma.sql`"guestFirstName" || ' ' || coalesce("guestLastName", '')`, email: Prisma.sql`"guestEmail"`, phone: Prisma.sql`"guestPhone"` })})
        ORDER BY "createdAt" DESC LIMIT 20`,
    ]);

    // Una misma persona una sola vez: por telefono, o por nombre si no dejo telefono.
    const tel = (p: string | null) => (p || "").replace(/\D/g, "").slice(-8);
    const nombre = (f: Fila) => ((f.firstName || "") + " " + (f.lastName || "")).trim().toLowerCase();
    const customers = [...fichas];
    for (const f of sinFicha) {
      const t = tel(f.phone);
      if (!customers.some((c) => (t ? tel(c.phone) === t : nombre(c) === nombre(f)))) customers.push(f);
    }
    return NextResponse.json({
      customers: customers.slice(0, 6).map((c) => ({ id: c.id, name: ((c.firstName || "") + " " + (c.lastName || "")).trim(), email: c.email || "", phone: c.phone || "" })),
    });
  } catch (error) {
    console.error("Error buscando clientes:", error);
    return NextResponse.json({ error: "No se pudo buscar" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
