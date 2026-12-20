"use client";
import { createElement, useCallback, useEffect, useRef, useState } from "react";

// Visor 3D de una figura escaneada. Usa <model-viewer> de Google (se carga solo
// cuando se abre): gira con el dedo o el mouse y abre la camara para verla en tu casa
// (Quick Look en iPhone, Scene Viewer en Android), siempre a tamaño real.
const SCRIPT = "https://ajax.googleapis.com/ajax/libs/model-viewer/4.1.0/model-viewer.min.js";

type Props = { nombre: string; alto: number; glb: string; usdz: string; poster?: string; qr: string };

const Cubo = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <path d="M12 2.8 20 7.2v9.6l-8 4.4-8-4.4V7.2z" /><path d="M4.2 7.3 12 11.7l7.8-4.4M12 11.7v9.3" />
  </svg>
);

function cargarScript() {
  if (document.querySelector(`script[src="${SCRIPT}"]`)) return;
  const s = document.createElement("script");
  s.type = "module";
  s.src = SCRIPT;
  document.head.appendChild(s);
}

export default function VerFigura3d({ nombre, alto, glb, usdz, poster, qr }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const visor = useRef<HTMLElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [cargada, setCargada] = useState(false);
  const [conCamara, setConCamara] = useState(false);
  const [esCelu, setEsCelu] = useState(false);

  const abrir = useCallback(() => {
    cargarScript();
    setEsCelu(matchMedia("(pointer: coarse)").matches);
    setAbierto(true);
    if (!dialogo.current?.open) dialogo.current?.showModal();
    document.documentElement.style.overflow = "hidden";
  }, []);
  const alCerrar = () => { setAbierto(false); setCargada(false); document.documentElement.style.overflow = ""; };

  // El QR de la compu abre la ficha con ?ver=3d: entra directo al 3D
  useEffect(() => {
    if (new URLSearchParams(location.search).get("ver") === "3d") abrir();
    return () => { document.documentElement.style.overflow = ""; };
  }, [abrir]);

  // model-viewer avisa cuando termino de cargar y si este celular puede abrir la camara
  useEffect(() => {
    const el = visor.current;
    if (!abierto || !el) return;
    const listo = () => { setCargada(true); setConCamara(Boolean((el as unknown as { canActivateAR?: boolean }).canActivateAR)); };
    el.addEventListener("load", listo);
    return () => el.removeEventListener("load", listo);
  }, [abierto]);

  const verEnCasa = () => (visor.current as unknown as { activateAR?: () => void })?.activateAR?.();

  return (
    <>
      <button type="button" className="arte-casa" onClick={abrir}>
        <Cubo />
        <span><strong>Mirala en 3D</strong>Girala para verla de todos lados, o con la cámara en tu casa, a tamaño real.</span>
      </button>

      <dialog ref={dialogo} className="arte-3d" aria-label={`${nombre} en 3D`} onClose={alCerrar}>
        {abierto && (
          <div className="arte-3d-caja">
            <div className="arte-3d-top">
              <p><strong>{nombre}</strong>{alto} cm de alto</p>
              <button type="button" aria-label="Cerrar" onClick={() => dialogo.current?.close()}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>

            <div className="arte-3d-escena arte-3d-figura">
              {!cargada && <p className="arte-3d-carga">Cargando la figura…</p>}
              {createElement("model-viewer", {
                ref: visor, src: glb, "ios-src": usdz, poster, alt: `${nombre}, modelo 3D`,
                "camera-controls": "", "auto-rotate": "", "auto-rotate-delay": "800", "rotation-per-second": "18deg",
                "touch-action": "pan-y", "interaction-prompt": "none", "shadow-intensity": "0.8", "shadow-softness": "0.9",
                exposure: "1.05", "environment-image": "neutral", "camera-orbit": "0deg 80deg auto",
                ar: "", "ar-modes": "webxr scene-viewer quick-look", "ar-scale": "fixed", "ar-placement": "floor",
                style: { width: "100%", height: "100%", background: "transparent", opacity: cargada ? 1 : 0, transition: "opacity 0.3s" },
              })}
              {!esCelu && (
                <div className="arte-3d-qr"><span dangerouslySetInnerHTML={{ __html: qr }} /><p>Escaneá y mirala <strong>en tu casa</strong></p></div>
              )}
            </div>

            <div className="arte-3d-pie">
              {esCelu && conCamara && <button type="button" onClick={verEnCasa}><Cubo />Ver en tu casa</button>}
              <p>{esCelu
                ? conCamara ? "Apuntá al piso y movete despacio hasta que aparezca. Se ve en tamaño real." : "Girala con el dedo. Para verla con la cámara, abrí esta página en Safari (iPhone) o Chrome (Android)."
                : "Girala con el mouse. Para verla en tu casa, escaneá el código con el celular."}</p>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
