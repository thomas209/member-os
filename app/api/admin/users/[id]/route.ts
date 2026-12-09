import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

// Activar/desactivar, cambiar rol o cambiar contraseña. No se borra nadie:
// desactivar alcanza (y sus ventas quedan con su nombre).
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    const { id } = await params;
    const body = await request.json();
    const data: { isActive?: boolean; role?: "ADMIN" | "VENDEDOR"; passwordHash?: string } = {};

    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    if (body.role === "ADMIN" || body.role === "VENDEDOR") data.role = body.role;
    if (typeof body.password === "string" && body.password) {
      if (body.password.length < 8) return NextResponse.json({ error: "La contraseña tiene que tener al menos 8 caracteres" }, { status: 400 });
      data.passwordHash = await bcrypt.hash(body.password, 10);
    }

    // Que nadie se deje afuera a si mismo
    if (id === token?.id && (data.isActive === false || data.role === "VENDEDOR")) {
      return NextResponse.json({ error: "No podés desactivarte ni sacarte el rol de admin a vos mismo" }, { status: 400 });
    }

    await prisma.adminUser.update({ where: { id }, data });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error actualizando usuario:", error);
    return NextResponse.json({ error: "No se pudo actualizar el usuario" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
