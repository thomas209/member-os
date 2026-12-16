"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// cajaCerrada: la caja de esa venta ya se cerro. Solo un admin puede anularla, con motivo.
export default function VoidSaleButton({ orderId, cajaCerrada = false }: { orderId: string; cajaCerrada?: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [motivo, setMotivo] = useState("");
  const [rol, setRol] = useState<string | null>(null);

  useEffect(() => {
    if (cajaCerrada) fetch("/api/admin/me").then((r) => r.json()).then((x) => setRol(x.role || "")).catch(() => setRol(""));
  }, [cajaCerrada]);

  const handleVoid = async () => {
    if (cajaCerrada && !motivo.trim()) return setError("Escribí el motivo");
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/pos/order/" + orderId + "/void", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo: motivo.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo anular la venta");
        setLoading(false);
        return;
      }
      router.refresh();
    } catch {
      setError("Error de conexion");
      setLoading(false);
    }
  };

  if (cajaCerrada && rol === null) return null;
  if (cajaCerrada && rol !== "SUPER_ADMIN" && rol !== "ADMIN") {
    return <p style={{ fontSize: "12px", color: "#A3A3A3", textAlign: "center" }}>La caja de este turno ya está cerrada: solo un administrador puede anular la venta.</p>;
  }

  if (!confirming) {
    return (
      <button
        onClick={() => setConfirming(true)}
        style={{ padding: "8px 14px", fontSize: "12px", fontWeight: "600", backgroundColor: "white", color: "#DC2626", border: "1px solid #DC2626", borderRadius: "6px", cursor: "pointer" }}
      >
        Anular venta
      </button>
    );
  }

  return (
    <div style={{ padding: "14px", border: "1px solid #DC2626", borderRadius: "8px", backgroundColor: "#FEE2E2", maxWidth: "340px", margin: "0 auto" }}>
      <p style={{ fontSize: "12px", color: "#DC2626", fontWeight: "600", marginBottom: "10px" }}>
        {cajaCerrada
          ? "La caja ya está cerrada. Se repone el stock y se corrige ese cierre: la venta sale de los totales y su efectivo se descuenta de lo contado. No se puede deshacer."
          : "Esto repone el stock vendido y saca la venta de los totales de caja. No se puede deshacer."}
      </p>
      {cajaCerrada && (
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (obligatorio)"
          style={{ width: "100%", padding: "10px 12px", fontSize: "16px", border: "1px solid #E8E8E8", borderRadius: "6px", marginBottom: "10px", boxSizing: "border-box" }} />
      )}
      {error && <p style={{ fontSize: "12px", color: "#DC2626", marginBottom: "10px" }}>{error}</p>}
      <div style={{ display: "flex", gap: "8px" }}>
        <button
          onClick={() => setConfirming(false)}
          disabled={loading}
          style={{ flex: 1, padding: "8px 14px", fontSize: "12px", fontWeight: "600", backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "6px", cursor: "pointer" }}
        >
          Cancelar
        </button>
        <button
          onClick={handleVoid}
          disabled={loading}
          style={{ flex: 1, padding: "8px 14px", fontSize: "12px", fontWeight: "700", backgroundColor: "#DC2626", color: "white", border: "none", borderRadius: "6px", cursor: loading ? "default" : "pointer", opacity: loading ? 0.6 : 1 }}
        >
          {loading ? "Anulando..." : "Confirmar"}
        </button>
      </div>
    </div>
  );
}
