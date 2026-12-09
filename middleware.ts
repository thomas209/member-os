import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Dejar pasar la página de login y el endpoint de next-auth
  if (pathname === "/admin/login" || pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });

  if (!token) {
    // Rutas de API: devolver 401 en vez de redirigir a una página HTML
    if (pathname.startsWith("/api/admin") || pathname === "/api/upload") {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    const loginUrl = new URL("/admin/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  // Vendedoras: solo la caja (POS) y sus comprobantes. Nada de pedidos, clientes,
  // productos, costos, cierres viejos ni configuracion.
  if (token.role === "VENDEDOR" && !permitidoVendedora(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Tu usuario solo tiene acceso a la caja" }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/admin/pos", request.url));
  }

  return NextResponse.next();
}

function permitidoVendedora(pathname: string) {
  if (pathname === "/admin/pos") return true;
  if (pathname.startsWith("/admin/pos/receipt/")) return true;
  if (pathname.startsWith("/api/admin/pos/")) return true;
  if (pathname === "/api/admin/me") return true;
  return false;
}

export const config = {
  // /api/upload: solo lo usa el panel; sin login cualquiera podia subir a Cloudinary.
  matcher: ["/admin/:path*", "/api/admin/:path*", "/api/upload"],
};
