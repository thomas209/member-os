import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

// Quien esta logueado en el panel (para que el menu muestre solo lo que corresponde al rol).
export async function GET(request: NextRequest) {
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
  if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json({ name: token.name || "", email: token.email || "", role: token.role || "OPERATOR" });
}
export const dynamic = "force-dynamic";
