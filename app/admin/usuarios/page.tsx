"use client";
import { useEffect, useState } from "react";

type U = { id: string; firstName: string; lastName: string; email: string; role: string; isActive: boolean; lastLoginAt: string | null };

const ROLE_LABEL: Record<string, string> = { SUPER_ADMIN: "Admin", ADMIN: "Admin", OPERATOR: "Admin", VENDEDOR: "Vendedora" };

export default function UsuariosPage() {
  const [users, setUsers] = useState<U[]>([]);
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", password: "", role: "VENDEDOR" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const cargar = () => fetch("/api/admin/users").then((r) => r.json()).then((d) => setUsers(d.users || []));
  useEffect(() => { cargar(); }, []);

  const crear = async () => {
    setError(""); setMsg(""); setSaving(true);
    const res = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) return setError(data.error || "Error");
    setMsg("Usuario creado: " + form.firstName + " ya puede entrar con " + form.email);
    setForm({ firstName: "", lastName: "", email: "", password: "", role: "VENDEDOR" });
    cargar();
  };

  const cambiar = async (u: U, body: Record<string, unknown>, ok: string) => {
    setError(""); setMsg("");
    const res = await fetch("/api/admin/users/" + u.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) return setError(data.error || "Error");
    setMsg(ok);
    cargar();
  };

  const nuevaClave = (u: U) => {
    const p = window.prompt("Nueva contraseña para " + u.firstName + " (mínimo 8 caracteres):");
    if (p) cambiar(u, { password: p }, "Contraseña de " + u.firstName + " actualizada");
  };

  const input: React.CSSProperties = { width: "100%", padding: "12px", border: "1px solid #D1D1D1", fontSize: "14px", borderRadius: "10px", boxSizing: "border-box" };
  const label: React.CSSProperties = { display: "block", fontSize: "11px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#737373", marginBottom: "6px" };
  const btn: React.CSSProperties = { fontSize: "12px", fontWeight: 600, padding: "8px 12px", border: "1px solid #D1D1D1", background: "white", borderRadius: "8px", cursor: "pointer" };

  return (
    <div style={{ padding: "32px 20px", maxWidth: "820px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: 700, letterSpacing: "-0.02em", marginBottom: "4px" }}>Usuarios</h1>
      <p style={{ fontSize: "13px", color: "#737373", marginBottom: "24px" }}>
        Las <b>vendedoras</b> entran a la caja, a cargar productos y stock, y a etiquetas. No ven pedidos, clientes, la lista de productos con costos ni cierres anteriores. Cada venta, cierre y retiro queda con su nombre.
      </p>

      {msg && <p style={{ background: "#DCFCE7", color: "#166534", padding: "10px 14px", borderRadius: "10px", fontSize: "13px", marginBottom: "16px" }}>{msg}</p>}
      {error && <p style={{ background: "#FEE2E2", color: "#991B1B", padding: "10px 14px", borderRadius: "10px", fontSize: "13px", marginBottom: "16px" }}>{error}</p>}

      <div style={{ background: "white", border: "1px solid #E8E8E8", borderRadius: "16px", marginBottom: "28px" }}>
        {users.map((u) => (
          <div key={u.id} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px 16px", borderBottom: "1px solid #F4F4F4", flexWrap: "wrap", opacity: u.isActive ? 1 : 0.5 }}>
            <div style={{ flex: 1, minWidth: "180px" }}>
              <p style={{ fontSize: "14px", fontWeight: 600 }}>{u.firstName} {u.lastName}</p>
              <p style={{ fontSize: "12px", color: "#737373" }}>{u.email}</p>
            </div>
            <span style={{ fontSize: "11px", fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", padding: "4px 8px", borderRadius: "6px", background: u.role === "VENDEDOR" ? "#EFF6FF" : "#F4F4F4", color: u.role === "VENDEDOR" ? "#1D4ED8" : "#404040" }}>
              {ROLE_LABEL[u.role] || u.role}{u.isActive ? "" : " · inactivo"}
            </span>
            <button style={btn} onClick={() => nuevaClave(u)}>Cambiar contraseña</button>
            <button style={btn} onClick={() => cambiar(u, { isActive: !u.isActive }, u.firstName + (u.isActive ? " desactivada/o" : " activada/o"))}>
              {u.isActive ? "Desactivar" : "Activar"}
            </button>
          </div>
        ))}
      </div>

      <div style={{ background: "white", border: "1px solid #E8E8E8", borderRadius: "16px", padding: "20px" }}>
        <h2 style={{ fontSize: "15px", fontWeight: 700, marginBottom: "16px" }}>Agregar usuario</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", marginBottom: "12px" }}>
          <div><label style={label}>Nombre</label><input style={input} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></div>
          <div><label style={label}>Apellido</label><input style={input} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></div>
          <div><label style={label}>Email (para entrar)</label><input style={input} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div><label style={label}>Contraseña</label><input style={input} type="text" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Mínimo 8 caracteres" /></div>
        </div>
        <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
          {["VENDEDOR", "ADMIN"].map((r) => (
            <button key={r} onClick={() => setForm({ ...form, role: r })} style={{ ...btn, background: form.role === r ? "#0A0A0A" : "white", color: form.role === r ? "white" : "#0A0A0A", borderColor: form.role === r ? "#0A0A0A" : "#D1D1D1" }}>
              {r === "VENDEDOR" ? "Vendedora (caja y stock)" : "Admin (todo)"}
            </button>
          ))}
        </div>
        <button onClick={crear} disabled={saving} style={{ padding: "12px 20px", background: "#0A0A0A", color: "white", border: "none", borderRadius: "10px", fontSize: "13px", fontWeight: 600, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
          {saving ? "Creando…" : "Crear usuario"}
        </button>
      </div>
    </div>
  );
}
