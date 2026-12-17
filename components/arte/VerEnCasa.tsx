"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Props = { nombre: string; medidas: { alto: number; ancho: number }; profundidad: number; textura: string; glb: string; usdz: string; qr: string };
type Equipo = "iphone" | "android" | "celu-sin" | "compu";

const Cubo = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <path d="M12 2.8 20 7.2v9.6l-8 4.4-8-4.4V7.2z" /><path d="M4.2 7.3 12 11.7l7.8-4.4M12 11.7v9.3" />
  </svg>
);

// iPhone: la camara se abre con un link especial (rel="ar"). Android: con la app de Google.
function detectar(): Equipo {
  const ua = navigator.userAgent;
  // Los navegadores de adentro de Instagram y Facebook no dejan abrir la camara 3D
  if (/Instagram|FBAN|FBAV/.test(ua)) return "celu-sin";
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS\/|EdgiOS\/|FxiOS\/|GSA\/|DuckDuckGo\//.test(ua) || document.createElement("a").relList?.supports?.("ar") ? "iphone" : "celu-sin";
  if (/Android/.test(ua)) return /Firefox|OculusBrowser/.test(ua) ? "celu-sin" : "android";
  return matchMedia("(pointer: coarse)").matches ? "celu-sin" : "compu";
}

function abrirCamara(equipo: Equipo, { glb, usdz, nombre }: Props) {
  const a = document.createElement("a");
  if (equipo === "iphone") {
    a.rel = "ar";
    a.appendChild(document.createElement("img")); // sin esta imagen el iPhone no lo toma como 3D
    a.href = new URL(usdz, location.href).toString() + "#allowsContentScaling=0"; // tamaño real fijo
  } else {
    const q = new URLSearchParams({ mode: "ar_preferred", resizable: "false", enable_vertical_placement: "true", disable_occlusion: "true", title: nombre });
    a.href = `intent://arvr.google.com/scene-viewer/1.2?${q}&file=${encodeURIComponent(new URL(glb, location.href).toString())}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(location.href.split("#")[0])};end;`;
  }
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const INICIO = { x: -8, y: -32 };

export default function VerEnCasa(props: Props) {
  const { nombre, medidas, profundidad, textura, qr } = props;
  const dialogo = useRef<HTMLDialogElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [equipo, setEquipo] = useState<Equipo>("compu");
  const [giro, setGiro] = useState(INICIO);
  const [arrastrando, setArrastrando] = useState(false);
  const [cargada, setCargada] = useState(false);
  const desde = useRef({ px: 0, py: 0, x: 0, y: 0 });

  const abrir = useCallback(() => {
    setEquipo(detectar());
    setGiro(INICIO);
    setAbierto(true);
    if (!dialogo.current?.open) dialogo.current?.showModal();
    document.documentElement.style.overflow = "hidden";
  }, []);
  const alCerrar = () => { setAbierto(false); document.documentElement.style.overflow = ""; };

  // El QR de la compu abre la ficha con ?ver=3d: entra directo al 3D
  useEffect(() => {
    if (new URLSearchParams(location.search).get("ver") === "3d") abrir();
    return () => { document.documentElement.style.overflow = ""; };
  }, [abrir]);

  const girar = (x: number, y: number) => setGiro({ x: Math.max(-35, Math.min(35, x)), y: Math.max(-72, Math.min(72, y)) });
  const tecla = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [0, -6], ArrowRight: [0, 6], ArrowUp: [6, 0], ArrowDown: [-6, 0] }[e.key];
    if (!d) return;
    e.preventDefault();
    girar(giro.x + d[0], giro.y + d[1]);
  };

  const ayuda = {
    iphone: "Apuntá a la pared y movete despacio hasta que aparezca. Si queda en el piso, arrastralo con el dedo hasta la pared.",
    android: "Apuntá a la pared y movete despacio hasta que aparezca. Se ve en tamaño real.",
    "celu-sin": "Giralo con el dedo. Para verlo con la cámara, abrí esta página en Safari (iPhone) o Chrome (Android).",
    compu: "Giralo con el mouse. Para verlo en tu casa, escaneá el código con el celular.",
  }[equipo];
  const relacion = medidas.ancho / medidas.alto;

  return (
    <>
      <button type="button" className="arte-casa" onClick={abrir}>
        <Cubo />
        <span><strong>Miralo en tu casa</strong>En 3D y en tamaño real, con la cámara del celular.</span>
      </button>

      <dialog ref={dialogo} className="arte-3d" aria-label={`${nombre} en 3D`} onClose={alCerrar}>
        {abierto && (
          <div className="arte-3d-caja">
            <div className="arte-3d-top">
              <p><strong>{nombre}</strong>{medidas.alto} × {medidas.ancho} cm</p>
              <button type="button" aria-label="Cerrar" onClick={() => dialogo.current?.close()}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>

            <div className={"arte-3d-escena" + (arrastrando ? " moviendo" : "")} role="img" aria-label={`${nombre}, modelo 3D. Se gira con las flechas.`} tabIndex={0} onKeyDown={tecla}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); desde.current = { px: e.clientX, py: e.clientY, ...giro }; setArrastrando(true); }}
              onPointerMove={(e) => { if (arrastrando) girar(desde.current.x - (e.clientY - desde.current.py) * 0.3, desde.current.y + (e.clientX - desde.current.px) * 0.4); }}
              onPointerUp={() => setArrastrando(false)} onPointerCancel={() => setArrastrando(false)}>
              {!cargada && <p className="arte-3d-carga">Cargando el cuadro…</p>}
              <div className="arte-3d-cuadro" style={{ "--r": relacion, "--p": profundidad / medidas.ancho, transform: `rotateX(${giro.x}deg) rotateY(${giro.y}deg)`, opacity: cargada ? 1 : 0 } as React.CSSProperties}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={textura} alt="" draggable={false} onLoad={() => setCargada(true)} />
                <i className="izq" /><i className="der" /><i className="arr" /><i className="aba" />
              </div>
              {equipo === "compu" && (
                <div className="arte-3d-qr"><span dangerouslySetInnerHTML={{ __html: qr }} /><p>Escaneá y miralo <strong>en tu casa</strong></p></div>
              )}
            </div>

            <div className="arte-3d-pie">
              {(equipo === "iphone" || equipo === "android") && (
                <button type="button" onClick={() => abrirCamara(equipo, props)}><Cubo />Ver en tu casa</button>
              )}
              <p>{ayuda}</p>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
