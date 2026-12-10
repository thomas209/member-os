// Mientras carga una seccion del panel (al tocar el menu), se ve esto al instante
// en vez de quedarse la pantalla anterior congelada.
export default function Loading() {
  return (
    <div style={{ padding: "32px 24px" }}>
      <div className="adm-skel" style={{ width: "180px", height: "26px", marginBottom: "10px" }} />
      <div className="adm-skel" style={{ width: "260px", height: "14px", marginBottom: "28px" }} />
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="adm-skel" style={{ width: "100%", height: "56px", marginBottom: "10px", borderRadius: "12px" }} />
      ))}
      <style>{`
        .adm-skel { background: linear-gradient(90deg, #EAEAEA 25%, #F4F4F4 50%, #EAEAEA 75%); background-size: 200% 100%; animation: admSkel 1.1s ease-in-out infinite; border-radius: 8px; }
        @keyframes admSkel { 0% { background-position: 200% 0 } 100% { background-position: -200% 0 } }
      `}</style>
    </div>
  );
}
