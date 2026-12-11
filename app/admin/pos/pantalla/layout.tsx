import type { Metadata, Viewport } from "next";

// Pantalla del cliente: si en el iPad se agrega a la pantalla de inicio ("Agregar a inicio"),
// se abre como app, a pantalla completa y sin las barras de Safari.
export const metadata: Metadata = {
  title: "Member Club",
  appleWebApp: { capable: true, title: "Member Club", statusBarStyle: "black-translucent" },
  icons: { apple: "/icon-512.png" },
};

export const viewport: Viewport = {
  themeColor: "#0A0A0A",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function PantallaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
