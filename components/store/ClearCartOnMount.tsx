"use client";
import { useEffect } from "react";
import { useCartStore } from "@/store/cart";

// Vacia el carrito recien cuando el pedido ya existe (pagina de confirmado o
// de transferencia). Antes se vaciaba al tocar "Pagar", y si Mercado Pago
// rechazaba el pago el cliente volvia a un carrito vacio.
export default function ClearCartOnMount() {
  const clearCart = useCartStore((s) => s.clearCart);
  useEffect(() => {
    clearCart();
  }, [clearCart]);
  return null;
}
