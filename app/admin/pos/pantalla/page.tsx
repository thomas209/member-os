"use client";
import { useEffect, useState } from "react";

// Pantalla del cliente: se deja abierta en el iPad del mostrador, mirando al cliente.
// Muestra lo que la compu va sumando a la caja, el total y, si paga con transferencia, el alias.
// Lee lo que la compu ya manda al servidor (api/admin/pos/remote-scan). No escribe nada.

// El mismo logo que usa la web
const LOGO_URL = "https://res.cloudinary.com/dklvmlzds/image/upload/v1783912898/MEMBER_B_1_3_wyfasx.png";
const ALIAS = process.env.NEXT_PUBLIC_ALIAS_TRANSFERENCIA || "thomas.club";
const GRACIAS_MS = 10_000; // cuanto queda el "Gracias" despues de cobrar

type Item = { name: string; size: string; qty: number; price: number; image?: string | null };
type Estado = {
  conectada: boolean;
  items: Item[];
  subtotal: number;
  descuento: number;
  total: number;
  cobro: { metodo: string; transferencia: number } | null;
  venta: { numero: number; total: number; at: number } | null;
  now: number;
};

const $ = (n: number) => "$" + Math.round(n).toLocaleString("es-AR");

export default function PantallaCliente() {
  const [e, setE] = useState<Estado | null>(null);

  // Pregunta cada 1,2 s (solo con la pantalla prendida)
  useEffect(() => {
    let vivo = true;
    const pedir = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/admin/pos/remote-scan?pantalla=1", { cache: "no-store" });
        if (r.ok && vivo) setE(await r.json());
      } catch {}
    };
    pedir();
    const t = setInterval(pedir, 1200);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  // Que el iPad no se apague solo
  useEffect(() => {
    let lock: any = null;
    const pedir = async () => { try { lock = await (navigator as any).wakeLock?.request("screen"); } catch {} };
    pedir();
    const alVolver = () => { if (document.visibilityState === "visible") pedir(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { document.removeEventListener("visibilitychange", alVolver); try { lock?.release(); } catch {} };
  }, []);

  const items = e?.items || [];
  const prendas = items.reduce((a, i) => a + i.qty, 0);
  const gracias = !!e?.venta && items.length === 0 && e.now - e.venta.at < GRACIAS_MS;
  const transferencia = e?.cobro && e.cobro.transferencia > 0 ? e.cobro.transferencia : 0;

  let contenido;
  if (gracias) {
    contenido = (
      <div className="pc-centro pc-fade" key="gracias">
        {/* Estilo Apple: un check que se dibuja, una palabra y el detalle en gris */}
        <svg className="pc-check" viewBox="0 0 120 120" aria-hidden="true">
          <circle className="pc-check-circulo" cx="60" cy="60" r="54" />
          <path className="pc-check-tilde" d="M38 62 L53 77 L83 45" />
        </svg>
        <h1 className="pc-gracias">Gracias.</h1>
        <p className="pc-detalle">Compra #{String(e!.venta!.numero).padStart(4, "0")} · {$(e!.venta!.total)}</p>
        <img src={LOGO_URL} alt="Member Club" className="pc-marca" />
      </div>
    );
  } else if (items.length === 0) {
    contenido = (
      <div className="pc-centro pc-fade" key="bienvenida">
        {/* Logo animado: entra desenfocado, queda "respirando" y cada tanto le pasa un brillo */}
        <div className="pc-logo-wrap">
          <img src={LOGO_URL} alt="Member Club" className="pc-logo" />
          <span className="pc-brillo" aria-hidden="true" />
        </div>
        <p className="pc-sub pc-sub-in">Pinamar, Argentina</p>
      </div>
    );
  } else {
    contenido = (
      <div className="pc-venta pc-fade" key="venta">
        <div className="pc-lista">
          <p className="pc-titulo">Tu compra · {prendas} {prendas === 1 ? "prenda" : "prendas"}</p>
          {items.map((i, k) => (
            <div className="pc-item" key={k}>
              <div className="pc-foto">{i.image ? <img src={i.image} alt="" /> : null}</div>
              <div className="pc-info">
                <p className="pc-nombre">{i.name}</p>
                <p className="pc-talle">Talle {i.size}{i.qty > 1 ? " · " + i.qty + " unidades" : ""}</p>
              </div>
              <p className="pc-precio">{$(i.price * i.qty)}</p>
            </div>
          ))}
        </div>
        <div className="pc-lado">
          {transferencia > 0 ? (
            <div className="pc-transfer">
              <p className="pc-titulo">Transferí a este alias</p>
              <p className="pc-alias">{ALIAS}</p>
              <p className="pc-monto-label">Monto</p>
              <p className="pc-monto">{$(transferencia)}</p>
            </div>
          ) : (
            <div className="pc-totales">
              {e!.descuento > 0 && (
                <>
                  <div className="pc-fila"><span>Subtotal</span><span>{$(e!.subtotal)}</span></div>
                  <div className="pc-fila"><span>Descuento</span><span>−{$(e!.descuento)}</span></div>
                </>
              )}
              <p className="pc-monto-label">Total</p>
              <p className="pc-total">{$(e!.total)}</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <main className="pc">
      {contenido}
      <style>{`
        html, body { margin: 0; background: #FFFFFF; }
        .pc { position: fixed; inset: 0; background: #FFFFFF; color: #0A0A0A; font-family: Inter, system-ui, -apple-system, sans-serif;
              -webkit-user-select: none; user-select: none; overflow: hidden; }
        .pc-fade { animation: pcIn .3s ease-out; }
        @keyframes pcIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        .pc-centro { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 40px; }
        .pc-logo { width: min(60vw, 520px); max-height: 40vh; height: auto; object-fit: contain; display: block; }
        .pc-check { width: clamp(88px, 11vw, 128px); height: auto; margin-bottom: 36px; }
        .pc-check-circulo { fill: none; stroke: #0A0A0A; stroke-width: 4; stroke-dasharray: 340; stroke-dashoffset: 340;
                            transform: rotate(-90deg); transform-origin: 60px 60px; animation: pcTrazo .7s cubic-bezier(.65,0,.35,1) forwards; }
        .pc-check-tilde { fill: none; stroke: #0A0A0A; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round;
                          stroke-dasharray: 70; stroke-dashoffset: 70; animation: pcTrazo .4s cubic-bezier(.65,0,.35,1) .6s forwards; }
        @keyframes pcTrazo { to { stroke-dashoffset: 0; } }
        .pc-gracias { font-size: clamp(56px, 8vw, 104px); font-weight: 700; letter-spacing: -0.045em; margin: 0; line-height: 1;
                      animation: pcIn .6s ease-out .8s both; }
        .pc-detalle { font-size: clamp(16px, 1.8vw, 22px); color: #737373; margin: 18px 0 0; letter-spacing: -0.01em;
                      animation: pcIn .6s ease-out 1s both; }
        .pc-marca { position: absolute; bottom: 48px; left: 0; right: 0; margin: 0 auto; width: min(18vw, 130px); height: auto;
                    object-fit: contain; opacity: .35; animation: pcIn .8s ease-out 1.2s both; }
        .pc-sub { font-size: 16px; letter-spacing: 0.2em; text-transform: uppercase; color: #737373; margin: 16px 0 0; }
        .pc-venta { height: 100%; display: grid; grid-template-columns: 1fr 42%; }
        .pc-lista { padding: 40px; overflow-y: auto; }
        .pc-titulo { font-size: 12px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: #737373; margin: 0 0 20px; }
        .pc-item { display: flex; align-items: center; gap: 16px; padding: 14px 0; border-bottom: 1px solid #E8E8E8; }
        .pc-foto { width: 72px; height: 72px; flex-shrink: 0; background: #F4F4F4; overflow: hidden; }
        .pc-foto img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .pc-info { flex: 1; min-width: 0; }
        .pc-nombre { font-size: 18px; font-weight: 600; margin: 0; }
        .pc-talle { font-size: 14px; color: #737373; margin: 4px 0 0; }
        .pc-precio { font-size: 18px; font-weight: 700; margin: 0; white-space: nowrap; }
        .pc-lado { background: #0A0A0A; color: #FFFFFF; display: flex; align-items: center; justify-content: center; padding: 40px; }
        .pc-lado .pc-titulo { color: #A3A3A3; }
        .pc-totales, .pc-transfer { width: 100%; }
        .pc-fila { display: flex; justify-content: space-between; font-size: 18px; color: #D1D1D1; padding: 6px 0; }
        .pc-monto-label { font-size: 12px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: #A3A3A3; margin: 24px 0 4px; }
        .pc-total { font-size: clamp(44px, 6.5vw, 88px); font-weight: 800; letter-spacing: -0.03em; margin: 0; line-height: 1; }
        .pc-alias { font-size: clamp(36px, 5.5vw, 72px); font-weight: 800; letter-spacing: -0.01em; margin: 0; word-break: break-all; line-height: 1.05; }
        .pc-monto { font-size: clamp(32px, 4.5vw, 56px); font-weight: 800; margin: 0; }
        .pc-logo-wrap { position: relative; animation: pcLogoIn 1.4s cubic-bezier(.2,.7,.2,1) both, pcRespira 6s ease-in-out 1.4s infinite; }
        .pc-brillo { position: absolute; inset: 0; pointer-events: none;
          -webkit-mask: url(${LOGO_URL}) center / contain no-repeat; mask: url(${LOGO_URL}) center / contain no-repeat;
          background: linear-gradient(110deg, transparent 35%, rgba(255,255,255,.9) 50%, transparent 65%);
          background-size: 300% 100%; background-position: 150% 0;
          animation: pcBrillo 7s ease-in-out 1.8s infinite; }
        .pc-sub-in { animation: pcIn .8s ease-out .9s both; }
        @keyframes pcLogoIn { from { opacity: 0; transform: scale(.92); filter: blur(14px); } to { opacity: 1; transform: none; filter: blur(0); } }
        @keyframes pcRespira { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.025); } }
        @keyframes pcBrillo { 0% { background-position: 150% 0; } 25%, 100% { background-position: -50% 0; } }
        @media (prefers-reduced-motion: reduce) {
          .pc-logo-wrap, .pc-brillo, .pc-sub-in, .pc-fade, .pc-gracias, .pc-detalle, .pc-marca { animation: none !important; }
          .pc-check-circulo, .pc-check-tilde { animation: none !important; stroke-dashoffset: 0; }
        }
        @media (max-width: 820px) and (orientation: portrait) {
          .pc-venta { grid-template-columns: 1fr; grid-template-rows: 1fr auto; }
          .pc-lado { padding: 32px; }
        }
      `}</style>
    </main>
  );
}
