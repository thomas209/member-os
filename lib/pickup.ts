// Puntos de retiro (pick up). Cada producto dice donde se puede retirar
// (Product.pickupLocation: "PINAMAR" | "CABA" | "AMBOS"). Un pedido solo
// puede retirarse en un punto que sirva para TODOS sus productos.

export type PickupId = "PINAMAR" | "CABA";

export const PICKUP_POINTS: Record<PickupId, { label: string; address: string }> = {
  PINAMAR: { label: "Retiro en Pinamar", address: "Av. Constitución 270, Pinamar" },
  CABA: { label: "Retiro en Recoleta (CABA)", address: "Av. Callao 1371, Recoleta" },
};

const lugaresDe = (location: string | null | undefined): PickupId[] =>
  location === "AMBOS" ? ["PINAMAR", "CABA"] : location === "CABA" ? ["CABA"] : ["PINAMAR"];

// Puntos de retiro validos para todo el carrito (interseccion).
export function pickupsFor(locations: (string | null | undefined)[]): PickupId[] {
  if (locations.length === 0) return [];
  return (["PINAMAR", "CABA"] as PickupId[]).filter((id) => locations.every((l) => lugaresDe(l).includes(id)));
}
