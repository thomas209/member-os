"use client";
import { useEffect, useRef, useState } from "react";
import type { Esquinas } from "@/lib/enderezar";

const NOMBRES = ["arriba a la izquierda", "arriba a la derecha", "abajo a la derecha", "abajo a la izquierda"];
const LUPA = 120;

// Foto con 4 puntos para marcar las esquinas del cuadro. Mientras se arrastra
// aparece una lupa, porque el dedo tapa justo la esquina.
export default function EsquinasFoto({ foto, esquinas, onChange }: { foto: HTMLCanvasElement; esquinas: Esquinas; onChange: (e: Esquinas) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const vista = useRef<HTMLCanvasElement>(null);
  const lupa = useRef<HTMLCanvasElement>(null);
  const [activa, setActiva] = useState<number | null>(null);

  useEffect(() => {
    const c = vista.current;
    if (!c) return;
    const e = Math.min(1, 1200 / Math.max(foto.width, foto.height));
    c.width = Math.round(foto.width * e);
    c.height = Math.round(foto.height * e);
    c.getContext("2d")!.drawImage(foto, 0, 0, c.width, c.height);
  }, [foto]);

  useEffect(() => {
    const c = lupa.current;
    if (activa === null || !c) return;
    const p = esquinas[activa];
    const lado = Math.max(foto.width, foto.height) * 0.07;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(foto, p.x * foto.width - lado / 2, p.y * foto.height - lado / 2, lado, lado, 0, 0, c.width, c.height);
  }, [activa, esquinas, foto]);

  const mover = (i: number, x: number, y: number) => {
    const lim = (n: number) => Math.min(1, Math.max(0, n));
    onChange(esquinas.map((p, j) => (j === i ? { x: lim(x), y: lim(y) } : p)) as Esquinas);
  };
  const desde = (e: React.PointerEvent, i: number) => {
    const r = caja.current!.getBoundingClientRect();
    mover(i, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  const tecla = (e: React.KeyboardEvent, i: number) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const paso = e.shiftKey ? 0.01 : 0.001;
    mover(i, esquinas[i].x + d[0] * paso, esquinas[i].y + d[1] * paso);
  };

  return (
    <div style={{ padding: "14px", margin: "0 -14px" }}>
      <div ref={caja} style={{ position: "relative", userSelect: "none", WebkitUserSelect: "none" }}>
        <canvas ref={vista} style={{ display: "block", width: "100%", height: "auto" }} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
          <path fillRule="evenodd" fill="rgba(10,10,10,0.45)" d={"M0 0H100V100H0Z M" + esquinas.map((p) => `${p.x * 100} ${p.y * 100}`).join("L") + "Z"} />
          <polygon points={esquinas.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")} fill="none" stroke="#FFFFFF" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        {esquinas.map((p, i) => (
          <button key={i} type="button" aria-label={"Esquina de " + NOMBRES[i]}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setActiva(i); }}
            onPointerMove={(e) => { if (activa === i) desde(e, i); }}
            onPointerUp={() => setActiva(null)} onPointerCancel={() => setActiva(null)}
            onKeyDown={(e) => tecla(e, i)}
            style={{ position: "absolute", left: p.x * 100 + "%", top: p.y * 100 + "%", width: "48px", height: "48px", marginLeft: "-24px", marginTop: "-24px", border: "none", background: "none", padding: 0, cursor: "grab", touchAction: "none", display: "grid", placeItems: "center" }}>
            <span style={{ width: "22px", height: "22px", borderRadius: "50%", border: "3px solid #FFFFFF", boxShadow: "0 0 0 1.5px #0A0A0A, inset 0 0 0 1.5px #0A0A0A" }} />
          </button>
        ))}
        {activa !== null && (
          // Pegada al dedo: arriba del punto, o abajo si el punto esta cerca del borde de arriba
          <div aria-hidden="true" style={{ position: "absolute", left: `clamp(0px, calc(${esquinas[activa].x * 100}% - ${LUPA / 2}px), calc(100% - ${LUPA}px))`, top: `calc(${esquinas[activa].y * 100}% ${esquinas[activa].y < 0.35 ? "+ 44px" : `- ${LUPA + 44}px`})`, width: LUPA, height: LUPA, borderRadius: "50%", overflow: "hidden", border: "3px solid #FFFFFF", boxShadow: "0 6px 24px rgba(0,0,0,0.35)", pointerEvents: "none" }}>
            <canvas ref={lupa} width={LUPA * 2} height={LUPA * 2} style={{ width: "100%", height: "100%", display: "block" }} />
            <span style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: "1px", background: "#DC2626" }} />
            <span style={{ position: "absolute", top: "50%", left: 0, right: 0, height: "1px", background: "#DC2626" }} />
          </div>
        )}
      </div>
    </div>
  );
}
