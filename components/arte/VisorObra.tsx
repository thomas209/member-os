"use client";
import { useState } from "react";
import FotoObra from "@/components/arte/FotoObra";
import type { Obra } from "@/lib/arte";

type Vista = "obra" | "detalle" | "pared";
const VISTAS: { id: Vista; nombre: string }[] = [
  { id: "obra", nombre: "Obra" },
  { id: "detalle", nombre: "Detalle" },
  { id: "pared", nombre: "En la pared" },
];
// El sillon dibujado mide 2 metros: con las medidas cargadas, el cuadro se ve a escala real.
const SILLON_CM = 200;

export default function VisorObra({ obra }: { obra: Obra }) {
  const [vista, setVista] = useState<Vista>("obra");
  if (!obra.foto) return <div className="arte-visor" />;
  const alt = `${obra.nombre}, cuadro de ${obra.autor}`;
  // Ancho del cuadro respecto del sillon. Sin medidas, un tamaño de referencia.
  const relacion = obra.medidas ? obra.medidas.ancho / SILLON_CM : 0.68;

  return (
    <div>
      <div className="arte-visor">
        {vista === "obra" && (
          <div className="arte-visor-obra">
            <FotoObra foto={obra.foto} alt={alt} sizes="(max-width: 767px) 90vw, 60vw" prioridad className="arte-cuadro" />
          </div>
        )}
        {vista === "detalle" && obra.detalle && (
          <FotoObra foto={obra.detalle} alt={`Detalle de ${obra.nombre}`} sizes="(max-width: 767px) 180vw, 70vw" className="arte-visor-detalle" />
        )}
        {vista === "pared" && (
          <div className="arte-ambiente" style={{ "--rel": relacion } as React.CSSProperties}>
            <div className="arte-piso" />
            <div className="arte-ambiente-cuadro">
              <FotoObra foto={obra.foto} alt={`${obra.nombre} colgado arriba de un sillón`} sizes="(max-width: 767px) 60vw, 30vw" className="arte-cuadro" />
            </div>
            <svg aria-hidden="true" viewBox="0 0 300 92" className="arte-sillon">
              <rect x="22" y="0" width="256" height="58" fill="#8C8C8A" /><rect x="0" y="22" width="34" height="58" fill="#777775" />
              <rect x="266" y="22" width="34" height="58" fill="#777775" /><rect x="34" y="42" width="114" height="28" fill="#9C9C9A" />
              <rect x="152" y="42" width="114" height="28" fill="#9C9C9A" /><rect x="12" y="80" width="8" height="12" fill="#2B2B2B" />
              <rect x="280" y="80" width="8" height="12" fill="#2B2B2B" />
            </svg>
            {!obra.medidas && <p className="arte-escala">Tamaño de referencia</p>}
          </div>
        )}
      </div>
      <div className="arte-vistas">
        {VISTAS.map((v) => (
          <button key={v.id} type="button" aria-pressed={vista === v.id} onClick={() => setVista(v.id)}>{v.nombre}</button>
        ))}
      </div>
    </div>
  );
}
