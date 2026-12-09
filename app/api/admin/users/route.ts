import { NextResponse, NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

// Usuarios del panel. Solo para admins (el middleware ya bloquea a las vendedoras).
const ROLES = ["ADMIN", "VENDEDOR"] as const;

export async function GET() {
  const users = await prisma.adminUser.findMany({
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    select: { id: true, firstName: true, lastName: true, email: true, role: true, isActive: true, lastLoginAt: true },
  });
  return NextResponse.json({ users });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const firstName = String(body.firstName || "").trim();
    const lastName = String(body.lastName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const role = ROLES.includes(body.role) ? body.role : "VENDEDOR";

    if (!firstName || !email.includes("@")) return NextResponse.json({ error: "Completá nombre y email" }, { status: 400 });
    if (password.length < 8) return NextResponse.json({ error: "La contraseña tiene que tener al menos 8 caracteres" }, { status: 400 });

    const user = await prisma.adminUser.create({
      data: { firstName, lastName, email, role, passwordHash: await bcrypt.hash(password, 10) },
      select: { id: true },
    });
    return NextResponse.json({ user }, { status: 201 });
  } catch (error: any) {
    if (error?.code === "P2002") return NextResponse.json({ error: "Ya existe un usuario con ese email" }, { status: 400 });
    console.error("Error creando usuario:", error);
    return NextResponse.json({ error: "No se pudo crear el usuario" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
