import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Panel viejo (app/(admin): /dashboard, /orders/<id>, /login) quedo publicado SIN login.
  // Se manda todo al panel nuevo, que si pide login.
  if (pathname === "/login" || pathname.startsWith("/dashboard") || pathname.startsWith("/orders/")) {
    const destino = pathname.startsWith("/dashboard/orders/") || pathname.startsWith("/orders/")
      ? "/admin/orders/" + pathname.split("/").pop()
      : pathname === "/login" ? "/admin/login" : "/admin/orders";
    return NextResponse.redirect(new URL(destino, request.url));
  }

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
  if (token.role === "VENDEDOR" && !permitidoVendedora(pathname, request.method)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Tu usuario solo tiene acceso a la caja" }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/admin/pos", request.url));
  }

  return NextResponse.next();
}

// Vendedoras: caja + cargar productos/stock desde el local + etiquetas.
function permitidoVendedora(pathname: string, method: string) {
  // Caja
  if (pathname === "/admin/pos") return true;
  if (pathname === "/admin/pos/pantalla") return true;
  if (pathname.startsWith("/admin/pos/receipt/")) return true;
  if (pathname.startsWith("/api/admin/pos/")) return true;
  if (pathname === "/api/admin/me") return true;
  // Cargar stock (productos nuevos con foto, o sumar stock a uno que ya existe)
  if (pathname === "/admin/stock/cargar") return true;
  if (pathname === "/api/upload" && method === "POST") return true;
  if (pathname === "/api/admin/products" && (method === "GET" || method === "POST")) return true;
  if (pathname === "/api/admin/stock/adjust" && method === "POST") return true;
  if (pathname === "/api/admin/brands" && (method === "GET" || method === "POST")) return true;
  if (pathname === "/api/admin/categories" && method === "GET") return true;
  // Etiquetas
  if (pathname === "/admin/labels") return true;
  // Publicar en la web (subir fotos de estudio; el precio no lo pueden cambiar, lo valida la API)
  if (pathname === "/admin/publicar" || pathname.startsWith("/admin/publicar/")) return true;
  if (/^\/api\/admin\/products\/[^/]+\/publicar$/.test(pathname) && method === "POST") return true;
  if (pathname === "/api/admin/cloudinary-search" && method === "GET") return true;
  return false;
}

export const config = {
  // /api/upload: solo lo usa el panel; sin login cualquiera podia subir a Cloudinary.
  matcher: ["/admin/:path*", "/api/admin/:path*", "/api/upload", "/dashboard/:path*", "/orders/:path*", "/login"],
};
