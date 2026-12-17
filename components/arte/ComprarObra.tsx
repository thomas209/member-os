"use client";
import { useState } from "react";
import { useCartStore } from "@/store/cart";
import { buildWhatsappLink } from "@/lib/whatsapp";
import { STORE_WHATSAPP_NUMBER } from "@/lib/bankDetails";
import { urlFoto, type Obra } from "@/lib/arte";

// Compra de una obra: sin talles. Se agrega directo, de a una.
export default function ComprarObra({ obra, url }: { obra: Obra; url: string }) {
  const addItem = useCartStore((s) => s.addItem);
  const [agregado, setAgregado] = useState(false);
  const [aviso, setAviso] = useState("");

  const agregar = () => {
    if (!obra.variante) return;
    const ok = addItem({
      variantId: obra.variante.id,
      productId: obra.id,
      slug: obra.slug,
      name: obra.nombre,
      brand: obra.autor,
      size: "Único",
      price: obra.precio,
      image: obra.foto ? urlFoto(obra.foto, 640) : null,
      maxStock: obra.esCuadro ? 1 : obra.variante.stock,
    });
    if (!ok) { setAviso("Ya está en tu carrito"); return; }
    setAviso("");
    setAgregado(true);
    setTimeout(() => setAgregado(false), 2000);
  };

  const mensaje = `Hola! Quería consultar por "${obra.nombre}" (${obra.autor}).\n${url}`;
  return (
    <div className="arte-comprar">
      <button type="button" onClick={agregar} disabled={!obra.disponible} className={agregado ? "ok" : ""}>
        {agregado ? "Agregado ✓" : obra.disponible ? "Agregar al carrito" : "Vendida"}
      </button>
      <a href={buildWhatsappLink(STORE_WHATSAPP_NUMBER, mensaje)} target="_blank" rel="noopener noreferrer">Consultar por WhatsApp</a>
      {aviso && <p role="status">{aviso}</p>}
    </div>
  );
}
