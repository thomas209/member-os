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

  return NextResponse.next();
}

export const config = {
  // /api/upload: solo lo usa el panel; sin login cualquiera podia subir a Cloudinary.
  matcher: ["/admin/:path*", "/api/admin/:path*", "/api/upload"],
};
