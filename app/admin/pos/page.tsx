"use client";
import { useState, useRef, useEffect } from "react";
import { diaAR, esDeOtroDia } from "@/lib/diaAR";
import VentaFila, { type VentaItem } from "@/components/pos/VentaFila";
import { buildWhatsappLink } from "@/lib/whatsapp";
import CierreCaja from "@/components/pos/CierreCaja";
import { CARD_TYPES, usdTxt, type CardType } from "@/lib/payment-split";

const CARD_BUTTONS: Record<CardType, string> = { DEBITO: "Débito", CREDITO_1: "Crédito 1 pago", CREDITO_3: "Crédito 3 cuotas" };

type VariantSummary = { id: string; size: string; stock: number };

type SearchProduct = {
  productId: string;
  name: string;
  brand: string;
  colorName: string | null;
  colorHex: string | null;
  price: number;
  image: string | null;
  variants: VariantSummary[];
};

type ScannedItem = {
  variantId: string;
  productId: string;
  name: string;
  brand: string;
  size: string;
  colorName: string | null;
  colorHex: string | null;
  price: number;
  stock: number;
  image: string | null;
  allVariants: VariantSummary[];
  qty: number;
};

type CashSession = {
  id: string;
  openingAmount: number;
  openedAt: string;
  openedByName: string;
};

type PaymentMethod = "EFECTIVO" | "TARJETA" | "TRANSFERENCIA";

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
};

// El QR de las etiquetas ahora codifica la URL publica del producto (con ?v=<variantId>),
// para que un cliente que escanea con la camara caiga en la ficha de la tienda.
// El POS extrae el variantId de esa misma URL; si lo escaneado no es una URL (etiquetas
// viejas, o el lector USB tipeando el codigo suelto), lo usa tal cual, como antes.
function extractScannedVariantId(rawCode: string): string {
  const code = rawCode.trim();
  if (!code.startsWith("http://") && !code.startsWith("https://")) return code;
  try {
    const url = new URL(code);
    return url.searchParams.get("v") || code;
  } catch {
    return code;
  }
}

// Fila del carrito: foto, botones grandes y deslizar a la izquierda para borrar (celu).
function CartRow({ item, onQty, onRemove }: { item: ScannedItem; onQty: (q: number) => void; onRemove: () => void }) {
  const [dx, setDx] = useState(0);
  const inicio = useRef<number | null>(null);
  const BORRAR = 90;
  return (
    <div style={{ position: "relative", overflow: "hidden", borderBottom: "1px solid #F4F4F4" }}>
      <div style={{ position: "absolute", inset: 0, background: "#DC2626", color: "white", display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: "18px", fontSize: "13px", fontWeight: 700 }}>
        Borrar
      </div>
      <div
        onTouchStart={(e) => { inicio.current = e.touches[0].clientX; }}
        onTouchMove={(e) => { if (inicio.current !== null) setDx(Math.min(0, e.touches[0].clientX - inicio.current)); }}
        onTouchEnd={() => { if (dx < -BORRAR) onRemove(); setDx(0); inicio.current = null; }}
        style={{ position: "relative", display: "flex", gap: "12px", padding: "12px", background: "white", transform: `translateX(${dx}px)`, transition: inicio.current === null ? "transform .2s" : "none" }}
      >
        {item.image ? (
          <img src={item.image} alt={item.name} style={{ width: "64px", height: "64px", objectFit: "cover", borderRadius: "10px", flexShrink: 0 }} />
        ) : (
          <div style={{ width: "64px", height: "64px", backgroundColor: "#F4F4F4", borderRadius: "10px", flexShrink: 0 }} />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
            <p style={{ fontSize: "13px", fontWeight: 600, lineHeight: 1.3 }}>{item.name}</p>
            <button onClick={onRemove} aria-label="Sacar del carrito" style={{ width: "28px", height: "28px", flexShrink: 0, border: "none", background: "#F4F4F4", color: "#737373", borderRadius: "8px", cursor: "pointer", fontSize: "15px" }}>×</button>
          </div>
          <p style={{ fontSize: "12px", color: "#737373", marginTop: "2px" }}>
            Talle {item.size}
            {item.qty > item.stock ? (
              <span style={{ color: "#DC2626", fontWeight: 600 }}> · supera el stock ({item.stock})</span>
            ) : item.qty === item.stock ? (
              <span style={{ color: "#D97706", fontWeight: 600 }}> · última unidad</span>
            ) : null}
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "8px" }}>
            <button onClick={() => onQty(item.qty - 1)} disabled={item.qty <= 1} aria-label="Menos"
              style={{ width: "36px", height: "36px", border: "1px solid #E8E8E8", background: "white", borderRadius: "10px", fontSize: "18px", cursor: "pointer", opacity: item.qty <= 1 ? 0.35 : 1 }}>−</button>
            <span style={{ fontSize: "15px", fontWeight: 700, minWidth: "18px", textAlign: "center" }}>{item.qty}</span>
            <button onClick={() => onQty(item.qty + 1)} disabled={item.qty >= item.stock} aria-label="Más" title={item.qty >= item.stock ? "No hay más stock disponible" : undefined}
              style={{ width: "36px", height: "36px", border: "1px solid #E8E8E8", background: "white", borderRadius: "10px", fontSize: "18px", cursor: item.qty >= item.stock ? "not-allowed" : "pointer", opacity: item.qty >= item.stock ? 0.35 : 1 }}>+</button>
            <span style={{ fontSize: "14px", fontWeight: 700, marginLeft: "auto" }}>${(item.price * item.qty).toLocaleString("es-AR")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// "Bip" al escanear (Web Audio, sin archivos). El navegador solo deja sonar despues de
// un toque del usuario: por eso se "desbloquea" al tocar Escanear / Recibir.
let audioCtx: AudioContext | null = null;
function desbloquearSonido() {
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  } catch {}
}
function bip(ok = true) {
  try {
    desbloquearSonido();
    const ctx = audioCtx;
    if (ctx) {
      const tonos = ok ? [{ f: 1760, t: 0, d: 0.09 }] : [{ f: 330, t: 0, d: 0.12 }, { f: 247, t: 0.16, d: 0.18 }];
      for (const { f, t, d } of tonos) {
        const osc = ctx.createOscillator();
        const vol = ctx.createGain();
        osc.type = ok ? "sine" : "square";
        osc.frequency.value = f;
        vol.gain.setValueAtTime(0.0001, ctx.currentTime + t);
        vol.gain.exponentialRampToValueAtTime(ok ? 0.35 : 0.2, ctx.currentTime + t + 0.01);
        vol.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + d);
        osc.connect(vol).connect(ctx.destination);
        osc.start(ctx.currentTime + t);
        osc.stop(ctx.currentTime + t + d + 0.02);
      }
    }
    navigator.vibrate?.(ok ? 60 : [80, 60, 80]);
  } catch {}
}

// Codigo unico por cobro (crypto.randomUUID no existe en http sin https, ej. probando por wifi).
function nuevoCodigo() {
  try { if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID(); } catch {}
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12) + "-" + Math.random().toString(36).slice(2, 12);
}

export default function PosPage() {
  // --- Caja ---
  // undefined = todavia no sabemos si hay caja abierta, null = no hay caja abierta
  const [cashSession, setCashSession] = useState<CashSession | null | undefined>(undefined);
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [openingAmountInput, setOpeningAmountInput] = useState("");
  const [openingCash, setOpeningCash] = useState(false);
  const [openCashError, setOpenCashError] = useState("");

  const [showCloseModal, setShowCloseModal] = useState(false);
  const [closeSummary, setCloseSummary] = useState<{ totals: Record<string, number>; expectedCash: number; orderCount: number; movementsNet?: { retiros: number; gastos: number; ingresos: number } } | null>(null);
  // Retiros / gastos / ingresos de efectivo
  const [showMovModal, setShowMovModal] = useState(false);
  const [movType, setMovType] = useState<"RETIRO" | "GASTO" | "INGRESO">("RETIRO");
  const [movAmount, setMovAmount] = useState("");
  const [movNote, setMovNote] = useState("");
  const [movError, setMovError] = useState("");
  const [movSaving, setMovSaving] = useState(false);
  const [movOk, setMovOk] = useState("");
  const [closingCountInput, setClosingCountInput] = useState("");
  const [closingCash, setClosingCash] = useState(false);
  const [closeResult, setCloseResult] = useState<{ expectedCash: number; counted: number; difference: number } | null>(null);
  const [closeError, setCloseError] = useState("");

  // --- Escaneo / carrito ---
  const [scanning, setScanning] = useState(false);
  const [lastScanned, setLastScanned] = useState<ScannedItem | null>(null);
  const [cart, setCart] = useState<ScannedItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const scannerRef = useRef<any>(null);
  const lastCodeRef = useRef<string>("");
  const lastScanTimeRef = useRef<number>(0);

  // --- Buscador manual (fallback si no se puede escanear) ---
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchProduct[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchTimeoutRef = useRef<any>(null);

  // --- Lector de codigo de barras/QR por USB (emula teclado + Enter) ---
  const [usbScanInput, setUsbScanInput] = useState("");
  const usbScanRef = useRef<HTMLInputElement>(null);

  // Se incrementa cada vez que se agrega un producto, para volver a
  // disparar la animacion de confirmacion aunque sea el mismo producto
  const [scanFlash, setScanFlash] = useState(0);
  // Celu como lector: el celu manda escaneos, la compu los recibe en el carrito.
  const [lectorMode, setLectorMode] = useState(false);
  const [recibirCelu, setRecibirCelu] = useState(false);
  const [lectorMsg, setLectorMsg] = useState("");
  // iPad: ultimo escaneo enviado (para talles y deshacer) y lo que tiene la caja de la compu
  const [lectorLast, setLectorLast] = useState<{ variantId: string; name: string; size: string; stock: number; allVariants: { id: string; size: string; stock: number }[] } | null>(null);
  const [cajaRemota, setCajaRemota] = useState<{ online: boolean; items: { name: string; size: string; qty: number; price: number }[]; total: number } | null>(null);
  const cartRef = useRef<ScannedItem[]>([]);
  const pantallaRef = useRef<Record<string, unknown>>({});
  const remoteCursorRef = useRef(0);
  useEffect(() => {
    try {
      setLectorMode(localStorage.getItem("memberos.pos.lector") === "1");
      setRecibirCelu(localStorage.getItem("memberos.pos.recibir") === "1");
    } catch {}
  }, []);

  // --- Cobro ---
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | "MIXTO" | null>(null);
  const [cardType, setCardType] = useState<CardType | null>(null);
  // Pago dividido: monto que se paga con cada medio (texto del input)
  const [splitInputs, setSplitInputs] = useState<Record<PaymentMethod, string>>({ EFECTIVO: "", TARJETA: "", TRANSFERENCIA: "" });
  // Dolares billete: cuantos y a cuanto se toman. La cotizacion queda recordada en este dispositivo.
  const [usdInput, setUsdInput] = useState("");
  const [cotizacionInput, setCotizacionInput] = useState("");
  const [notaInput, setNotaInput] = useState("");
  const [checkingOut, setCheckingOut] = useState(false);
  // Anti cobro doble: un codigo por venta. Se mantiene en los reintentos (si se corta
  // el wifi, reintentar no duplica) y se renueva recien cuando la venta sale bien.
  const checkoutKeyRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  // Si cambia el carrito es otra venta: codigo nuevo.
  useEffect(() => { if (!busyRef.current) checkoutKeyRef.current = null; }, [cart]);
  const [checkoutError, setCheckoutError] = useState("");
  const [lastSale, setLastSale] = useState<{ orderId: string; orderNumber: number; total: number; customerName: string; customerPhone: string; mailSent?: boolean; whatsappSent?: boolean } | null>(null);

  // --- Cupon y descuento manual (se cargan al momento de cobrar) ---
  const [couponCodeInput, setCouponCodeInput] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number } | null>(null);
  const [manualDiscountInput, setManualDiscountInput] = useState("");
  const [manualDiscountMode, setManualDiscountMode] = useState<"PERCENT" | "AMOUNT">("PERCENT");

  // --- Datos del cliente (opcionales, se cargan al momento de cobrar) ---
  const [showCustomerFields, setShowCustomerFields] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  // Autocompletar: clientes que ya compraron (local o web)
  const [clienteSugs, setClienteSugs] = useState<{ firstName: string; lastName: string; email: string; phone: string | null }[]>([]);
  const clienteTimer = useRef<any>(null);
  const buscarCliente = (q: string) => {
    if (clienteTimer.current) clearTimeout(clienteTimer.current);
    if (q.trim().length < 3) { setClienteSugs([]); return; }
    clienteTimer.current = setTimeout(() => {
      fetch("/api/admin/pos/customers?q=" + encodeURIComponent(q.trim())).then((r) => r.json()).then((d) => setClienteSugs(d.customers || [])).catch(() => {});
    }, 300);
  };
  const elegirCliente = (c: { firstName: string; lastName: string; email: string; phone: string | null }) => {
    setCustomerName((c.firstName + " " + c.lastName).trim());
    setCustomerEmail(c.email);
    setCustomerPhone(c.phone || "");
    setClienteSugs([]);
  };

  // --- Historial de ventas del turno ---
  // Caja que quedo abierta de otro dia: se avisa arriba y antes de cobrar
  const [avisoCajaVieja, setAvisoCajaVieja] = useState(false);
  const cajaVieja = !!cashSession && esDeOtroDia(cashSession.openedAt);
  const [showSalesModal, setShowSalesModal] = useState(false);
  const [salesList, setSalesList] = useState<
    { id: string; orderNumber: number; createdAt: string; paymentMethod: string | null; paymentLabel?: string; total: number; itemCount: number; status: string; sellerName?: string | null; notes?: string | null; customer?: string; items?: VentaItem[] }[] | null
  >(null);
  const [loadingSales, setLoadingSales] = useState(false);

  const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const manualDiscountRaw = Math.max(0, Number(manualDiscountInput) || 0);
  const manualDiscount =
    manualDiscountMode === "PERCENT"
      ? total * (Math.min(manualDiscountRaw, 100) / 100)
      : manualDiscountRaw;
  const discountAmount = Math.min(total, (appliedCoupon?.discountAmount || 0) + manualDiscount);
  const totalToCharge = total - discountAmount;
  const discountPercent = total > 0 ? Math.round((discountAmount / total) * 100) : 0;

  // Pago dividido: cuanto se cargo, cuanto falta y si esta listo para cobrar
  const splitAmounts = (Object.keys(PAYMENT_LABELS) as PaymentMethod[]).reduce(
    (acc, m) => ({ ...acc, [m]: Math.max(0, Number(splitInputs[m]) || 0) }),
    {} as Record<PaymentMethod, number>
  );
  const usd = Math.max(0, Number(usdInput) || 0);
  const cotizacion = Math.max(0, Number(cotizacionInput) || 0);
  const usdEnPesos = Math.round(usd * cotizacion);
  const splitSum = splitAmounts.EFECTIVO + splitAmounts.TARJETA + splitAmounts.TRANSFERENCIA + usdEnPesos;
  const splitRemaining = totalToCharge - splitSum;
  const splitUsed = (Object.keys(splitAmounts) as PaymentMethod[]).filter((m) => splitAmounts[m] > 0).length;
  // Dio dolares de mas: se le da vuelto en pesos (con tarjeta o transferencia, pasarse es un error de carga)
  const vueltoPesos = usdEnPesos > 0 && splitRemaining < -1 && !splitAmounts.TARJETA && !splitAmounts.TRANSFERENCIA && -splitRemaining < usdEnPesos ? -splitRemaining : 0;
  const splitReady = usd > 0 ? cotizacion > 0 && (Math.abs(splitRemaining) <= 1 || vueltoPesos > 0) : Math.abs(splitRemaining) <= 1 && splitUsed >= 2;
  const necesitaTipoTarjeta = selectedMethod === "TARJETA" || (selectedMethod === "MIXTO" && splitAmounts.TARJETA > 0);
  const canConfirm = !!selectedMethod && (selectedMethod !== "MIXTO" || splitReady) && (!necesitaTipoTarjeta || !!cardType);
  // Completa un medio con lo que falta para llegar al total
  const fillSplitRest = (m: PaymentMethod) => {
    const others = splitSum - splitAmounts[m];
    const rest = Math.max(0, Math.round(totalToCharge - others));
    setSplitInputs((prev) => ({ ...prev, [m]: rest ? String(rest) : "" }));
  };

  const fetchCashSession = async () => {
    try {
      const res = await fetch("/api/admin/pos/cash-register/current");
      const data = await res.json();
      setCashSession(data.session ?? null);
      // Caja cerrada: el monto inicial arranca con el fondo que se dejo en el ultimo cierre
      if (!data.session && typeof data.ultimoFondo === "number") setOpeningAmountInput((v) => v || String(data.ultimoFondo));
      return data;
    } catch {
      setCashSession(null);
      return null;
    }
  };

  useEffect(() => {
    fetchCashSession();
  }, []);

  // Foco automatico en el campo del lector USB al entrar a la pantalla,
  // para poder escanear sin tener que tocar nada primero
  useEffect(() => {
    usbScanRef.current?.focus();
  }, []);

  // Avisar antes de cerrar/navegar si hay algo en el carrito sin cobrar,
  // para no perder una venta a medio hacer por un toque accidental
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (cart.length === 0) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [cart.length]);

  const handleUsbScanKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const code = usbScanInput.trim();
    setUsbScanInput("");
    if (code) lookupVariant(code);
  };

  const openCashRegister = async () => {
    const amount = Number(openingAmountInput);
    if (isNaN(amount) || amount < 0) {
      setOpenCashError("Ingresa un monto valido");
      return;
    }
    setOpeningCash(true);
    setOpenCashError("");
    try {
      const res = await fetch("/api/admin/pos/cash-register/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openingAmount: amount }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOpenCashError(data.error || "No se pudo abrir la caja");
        setOpeningCash(false);
        return;
      }
      await fetchCashSession();
      setOpeningAmountInput("");
      setShowOpenModal(false);
    } catch {
      setOpenCashError("Error de conexion");
    }
    setOpeningCash(false);
  };

  const openCloseModal = async () => {
    setShowCloseModal(true);
    setCloseResult(null);
    setCloseError("");
    const data = await fetchCashSession();
    if (data?.session) {
      setCloseSummary({ totals: data.totals, expectedCash: data.expectedCash, orderCount: data.orderCount, movementsNet: data.movementsNet });
    }
  };

  const saveMovement = async () => {
    if (movSaving) return;
    setMovError("");
    const amount = Number(movAmount);
    if (!(amount > 0)) return setMovError("Poné el monto");
    if (!movNote.trim()) return setMovError("Poné el motivo");
    setMovSaving(true);
    try {
      const res = await fetch("/api/admin/pos/cash-register/movement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: movType, amount, note: movNote.trim() }),
      });
      const data = await res.json();
      if (!res.ok) { setMovError(data.error || "No se pudo registrar"); setMovSaving(false); return; }
      setMovOk((movType === "INGRESO" ? "Ingreso" : movType === "GASTO" ? "Gasto" : "Retiro") + " de $" + amount.toLocaleString("es-AR") + " registrado");
      setShowMovModal(false);
      setMovAmount(""); setMovNote("");
    } catch {
      setMovError("Error de conexión");
    }
    setMovSaving(false);
  };

  const closeCashRegister = async () => {
    if (!cashSession) return;
    const counted = Number(closingCountInput);
    if (isNaN(counted) || counted < 0) {
      setCloseError("Ingresa el monto contado en caja");
      return;
    }
    setClosingCash(true);
    setCloseError("");
    try {
      const res = await fetch("/api/admin/pos/cash-register/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: cashSession.id, closingAmountCounted: counted }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCloseError(data.error || "No se pudo cerrar la caja");
        setClosingCash(false);
        return;
      }
      setCloseResult({ expectedCash: data.expectedCash, counted: data.counted, difference: data.difference });
    } catch {
      setCloseError("Error de conexion");
    }
    setClosingCash(false);
  };

  const finishClosing = () => {
    setShowCloseModal(false);
    setCloseSummary(null);
    setCloseResult(null);
    setClosingCountInput("");
    // Si se cierra una caja de otro dia con una venta a medio armar, el carrito se
    // conserva para cobrarla en la caja nueva.
    if (!cajaVieja) setCart([]);
    setLastScanned(null);
    setLastSale(null);
    setCashSession(null);
    fetchCashSession(); // trae el fondo que se dejo, para la proxima apertura
  };

  const lookupVariant = async (scannedCode: string) => {
    const variantId = extractScannedVariantId(scannedCode);
    // Evitar procesar el mismo codigo repetido en menos de 2 segundos (la camara lee varias veces por segundo)
    const now = Date.now();
    if (variantId === lastCodeRef.current && now - lastScanTimeRef.current < 2000) return;
    lastCodeRef.current = variantId;
    lastScanTimeRef.current = now;

    // Modo lector: este celu no cobra, manda el producto a la caja de la compu.
    if (lectorMode) {
      setError("");
      setLectorMsg("Enviando…");
      try {
        const res = await fetch("/api/admin/pos/remote-scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ variantId }) });
        const data = await res.json();
        if (!res.ok) { setLectorMsg(""); setError(data.error || "No se pudo enviar a la caja"); bip(false); return; }
        setLectorMsg("✓ Enviado a la caja: " + data.name + " · talle " + data.size);
        setLectorLast({ variantId: data.variantId, name: data.name, size: data.size, stock: data.stock, allVariants: data.allVariants || [] });
        refrescarCajaRemota();
        setScanFlash((n) => n + 1);
        bip(true);
      } catch {
        setLectorMsg("");
        setError("Error de conexión");
      }
      return;
    }

    await addVariantToCart(variantId);
  };

  // Busca el talle y lo suma al carrito (lo usan el escaneo local y los escaneos que llegan del celu).
  const addVariantToCart = async (variantId: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/pos/variant/" + variantId);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Producto no encontrado");
        bip(false);
        setLoading(false);
        return;
      }
      const item: ScannedItem = { ...data, qty: 1 };
      setLastScanned(item);
      setCart((prev) => {
        const existing = prev.find((p) => p.variantId === item.variantId);
        if (existing) {
          return prev.map((p) => (p.variantId === item.variantId ? { ...p, qty: p.qty + 1 } : p));
        }
        return [...prev, item];
      });
      setScanFlash((n) => n + 1);
      bip(true);
      usbScanRef.current?.focus();
    } catch {
      setError("Error de conexion");
    }
    setLoading(false);
  };

  // La compu: cada 2,5 s (solo con la pestaña a la vista) pregunta si el celu mando algo y lo suma al carrito.
  useEffect(() => {
    if (!recibirCelu || lectorMode || !cashSession) return;
    let cancelado = false;
    const arrancar = async () => {
      // Al prender, se ignora lo que se haya escaneado antes
      try {
        const r = await fetch("/api/admin/pos/remote-scan?after=" + Date.now());
        const d = await r.json();
        remoteCursorRef.current = d.now || Date.now();
      } catch { remoteCursorRef.current = Date.now(); }
    };
    const tick = async () => {
      if (cancelado || document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/admin/pos/remote-scan?after=" + remoteCursorRef.current);
        const d = await r.json();
        for (const sc of (d.scans || []) as { variantId: string; at: number; action?: string }[]) {
          if (sc.at > remoteCursorRef.current) remoteCursorRef.current = sc.at;
          if (sc.action === "remove") {
            // "Deshacer" o cambio de talle desde el iPad: saca una unidad
            setCart((prev) => prev.flatMap((p) => (p.variantId !== sc.variantId ? [p] : p.qty > 1 ? [{ ...p, qty: p.qty - 1 }] : [])));
          } else {
            await addVariantToCart(sc.variantId);
          }
        }
      } catch {}
    };
    arrancar();
    const t = setInterval(tick, 2500);
    return () => { cancelado = true; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recibirCelu, lectorMode, !!cashSession]);

  // La compu: cuenta al servidor que esta escuchando y que tiene en el carrito (cada 10 s y cuando cambia).
  cartRef.current = cart;
  // Pantalla del cliente (iPad): descuento, total a cobrar, si se esta cobrando con transferencia y la ultima venta.
  const transferenciaACobrar = !showPaymentModal ? 0
    : selectedMethod === "TRANSFERENCIA" ? totalToCharge
    : selectedMethod === "MIXTO" ? splitAmounts.TRANSFERENCIA : 0;
  pantallaRef.current = {
    recibe: recibirCelu,
    descuento: discountAmount,
    totalACobrar: totalToCharge,
    cobro: showPaymentModal && selectedMethod ? { metodo: selectedMethod, transferencia: transferenciaACobrar } : null,
    venta: lastSale ? { numero: lastSale.orderNumber, total: lastSale.total, nombre: lastSale.customerName, mail: !!lastSale.mailSent, whatsapp: !!lastSale.whatsappSent } : null,
  };
  const enviarLatido = () => {
    const c = cartRef.current;
    fetch("/api/admin/pos/remote-scan", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: c.map((i) => ({ name: i.name, size: i.size, qty: i.qty, price: i.price, image: i.image })),
        total: c.reduce((a, i) => a + i.price * i.qty, 0),
        ...pantallaRef.current,
      }),
    }).catch(() => {});
  };
  // Se manda siempre que la caja este abierta: lo usa el lector (si "Recibir" esta prendido) y la pantalla del cliente.
  useEffect(() => {
    if (lectorMode || !cashSession) return;
    const t = setTimeout(enviarLatido, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, recibirCelu, lectorMode, !!cashSession, showPaymentModal, selectedMethod, totalToCharge, transferenciaACobrar, lastSale?.orderNumber]);
  useEffect(() => {
    if (lectorMode || !cashSession) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") enviarLatido(); }, 10_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lectorMode, !!cashSession]);

  // iPad: cada 3 s mira si la compu esta conectada y que tiene en el carrito
  const refrescarCajaRemota = () => {
    fetch("/api/admin/pos/remote-scan?estado=1").then((r) => r.json()).then((d) => setCajaRemota({ online: !!d.online, items: d.items || [], total: d.total || 0 })).catch(() => {});
  };
  useEffect(() => {
    if (!lectorMode || !cashSession) { setCajaRemota(null); return; }
    refrescarCajaRemota();
    const t = setInterval(() => { if (document.visibilityState === "visible") refrescarCajaRemota(); }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lectorMode, !!cashSession]);

  // iPad en modo lector: la pantalla no se apaga sola
  useEffect(() => {
    if (!lectorMode) return;
    let lock: any = null;
    const pedir = async () => {
      try { lock = await (navigator as any).wakeLock?.request("screen"); } catch {}
    };
    pedir();
    const alVolver = () => { if (document.visibilityState === "visible") pedir(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { document.removeEventListener("visibilitychange", alVolver); try { lock?.release(); } catch {} };
  }, [lectorMode]);

  const enviarAccionLector = async (body: Record<string, string>, okMsg: string) => {
    setError("");
    try {
      const res = await fetch("/api/admin/pos/remote-scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "No se pudo"); return null; }
      setLectorMsg(okMsg);
      refrescarCajaRemota();
      return data;
    } catch {
      setError("Error de conexión");
      return null;
    }
  };
  const deshacerUltimo = async () => {
    if (!lectorLast) return;
    const ok = await enviarAccionLector({ variantId: lectorLast.variantId, action: "remove" }, "↩ Se sacó de la caja: " + lectorLast.name + " · talle " + lectorLast.size);
    if (ok) setLectorLast(null);
  };
  const cambiarTalleLector = async (v: { id: string; size: string; stock: number }) => {
    if (!lectorLast || v.id === lectorLast.variantId) return;
    const ok = await enviarAccionLector({ variantId: v.id, from: lectorLast.variantId, action: "swap" }, "✓ Cambiado a talle " + v.size + ": " + lectorLast.name);
    if (ok) setLectorLast({ ...lectorLast, variantId: v.id, size: v.size, stock: v.stock });
  };

  const toggleLector = () => {
    if (scanning) stopScanning();
    const v = !lectorMode;
    setLectorMode(v);
    setLectorMsg("");
    if (v) setRecibirCelu(false);
    try { localStorage.setItem("memberos.pos.lector", v ? "1" : "0"); if (v) localStorage.setItem("memberos.pos.recibir", "0"); } catch {}
  };
  const toggleRecibir = () => {
    desbloquearSonido();
    const v = !recibirCelu;
    setRecibirCelu(v);
    if (v) setLectorMode(false);
    try { localStorage.setItem("memberos.pos.recibir", v ? "1" : "0"); if (v) localStorage.setItem("memberos.pos.lector", "0"); } catch {}
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (value.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    searchTimeoutRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch("/api/admin/pos/search?q=" + encodeURIComponent(value.trim()));
        const data = await res.json();
        setSearchResults(data.products || []);
      } catch {
        setSearchResults([]);
      }
      setSearching(false);
    }, 300);
  };

  // Elegir un producto de los resultados de busqueda: arma el item igual que un escaneo,
  // agarrando el primer talle con stock (o el primero disponible si estan todos en 0)
  const selectSearchProduct = (product: SearchProduct) => {
    const variant = product.variants.find((v) => v.stock > 0) || product.variants[0];
    if (!variant) return;

    const item: ScannedItem = {
      variantId: variant.id,
      productId: product.productId,
      name: product.name,
      brand: product.brand,
      size: variant.size,
      colorName: product.colorName,
      colorHex: product.colorHex,
      price: product.price,
      stock: variant.stock,
      image: product.image,
      allVariants: product.variants,
      qty: 1,
    };

    setLastScanned(item);
    setCart((prev) => {
      const existing = prev.find((p) => p.variantId === item.variantId);
      if (existing) {
        return prev.map((p) => (p.variantId === item.variantId ? { ...p, qty: p.qty + 1 } : p));
      }
      return [...prev, item];
    });

    setSearchQuery("");
    setSearchResults(null);
    setError("");
    setScanFlash((n) => n + 1);
    usbScanRef.current?.focus();
  };

  // Corregir el talle sin volver a escanear: usa la data que ya tenemos de allVariants
  const switchToSize = (newVariant: VariantSummary) => {
    if (!lastScanned || newVariant.id === lastScanned.variantId) return;

    const previousVariantId = lastScanned.variantId;
    const newItem: ScannedItem = {
      ...lastScanned,
      variantId: newVariant.id,
      size: newVariant.size,
      stock: newVariant.stock,
    };

    setCart((prev) => {
      const previousInCart = prev.find((p) => p.variantId === previousVariantId);
      const qtyToMove = previousInCart ? previousInCart.qty : 1;
      const withoutOld = prev.filter((p) => p.variantId !== previousVariantId);
      const existingNew = withoutOld.find((p) => p.variantId === newVariant.id);
      if (existingNew) {
        return withoutOld.map((p) => (p.variantId === newVariant.id ? { ...p, qty: p.qty + qtyToMove } : p));
      }
      return [...withoutOld, { ...newItem, qty: qtyToMove }];
    });

    setLastScanned(newItem);
  };

  const startScanning = async () => {
    desbloquearSonido();
    setError("");
    setScanning(true);
  };

  useEffect(() => {
    if (!scanning) return;

    let isMounted = true;

    import("html5-qrcode").then(({ Html5Qrcode }) => {
      if (!isMounted) return;
      const scanner = new Html5Qrcode("qr-reader");
      scannerRef.current = scanner;

      scanner
        .start(
          { facingMode: "environment" },
          // Cuadro de lectura proporcional (en el celu ocupa casi todo el ancho)
          { fps: 10, qrbox: (w: number, h: number) => { const lado = Math.floor(Math.min(w, h) * 0.75); return { width: lado, height: lado }; } },
          (decodedText: string) => {
            lookupVariant(decodedText);
          },
          () => {}
        )
        .catch(() => {
          setError("No se pudo acceder a la camara. Revisa los permisos.");
          setScanning(false);
        });
    });

    return () => {
      isMounted = false;
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, [scanning]);

  const stopScanning = () => {
    setScanning(false);
  };

  const removeFromCart = (variantId: string) => {
    setCart((prev) => prev.filter((p) => p.variantId !== variantId));
  };

  const updateQty = (variantId: string, qty: number) => {
    if (qty < 1) return;
    setCart((prev) => prev.map((p) => (p.variantId === variantId ? { ...p, qty } : p)));
  };

  const openPaymentModal = (cobrarIgual = false) => {
    if (cart.length === 0) return;
    // Se puede escanear y ver stock sin caja abierta, pero para cobrar hace falta una sesion
    if (!cashSession) {
      setOpenCashError("");
      setShowOpenModal(true);
      return;
    }
    if (cajaVieja && !cobrarIgual) {
      setAvisoCajaVieja(true);
      return;
    }
    setSelectedMethod(null);
    setCardType(null);
    setSplitInputs({ EFECTIVO: "", TARJETA: "", TRANSFERENCIA: "" });
    setUsdInput("");
    try { setCotizacionInput(localStorage.getItem("memberos.pos.cotizacion") || ""); } catch {}
    setNotaInput("");
    setCheckoutError("");
    setCouponCodeInput("");
    setCouponError("");
    setAppliedCoupon(null);
    setManualDiscountInput("");
    setManualDiscountMode("PERCENT");
    setShowCustomerFields(false);
    setCustomerName("");
    setCustomerEmail("");
    setCustomerPhone("");
    setShowPaymentModal(true);
  };

  const applyCoupon = async () => {
    if (!couponCodeInput.trim()) return;
    setApplyingCoupon(true);
    setCouponError("");
    try {
      const res = await fetch("/api/admin/pos/coupon/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: couponCodeInput.trim(), subtotal: total }),
      });
      const data = await res.json();
      if (!data.valid) {
        setCouponError(data.error || "Cupon invalido");
        setApplyingCoupon(false);
        return;
      }
      setAppliedCoupon({ code: data.code, discountAmount: data.discountAmount });
      setCouponCodeInput("");
    } catch {
      setCouponError("Error de conexion");
    }
    setApplyingCoupon(false);
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponError("");
  };

  const confirmCheckout = async () => {
    if (!canConfirm || !selectedMethod || cart.length === 0) return;
    if (busyRef.current) return; // doble toque
    busyRef.current = true;
    if (!checkoutKeyRef.current) checkoutKeyRef.current = nuevoCodigo();
    setCheckingOut(true);
    setCheckoutError("");
    try {
      const res = await fetch("/api/admin/pos/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((c) => ({ variantId: c.variantId, qty: c.qty })),
          paymentMethod: selectedMethod,
          paymentSplit: selectedMethod === "MIXTO" ? splitAmounts : undefined,
          usd: selectedMethod === "MIXTO" && usd > 0 ? usd : undefined,
          cotizacion: selectedMethod === "MIXTO" && usd > 0 ? cotizacion : undefined,
          cardType: necesitaTipoTarjeta ? cardType : undefined,
          notes: notaInput.trim(),
          couponCode: appliedCoupon?.code,
          manualDiscount,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          idempotencyKey: checkoutKeyRef.current,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.detail) {
          setCheckoutError(
            "Stock insuficiente: " + data.detail.productName + " talle " + data.detail.size + " (quedan " + data.detail.available + ")"
          );
        } else {
          setCheckoutError(data.error || "No se pudo procesar el cobro");
        }
        setCheckingOut(false);
        busyRef.current = false;
        return;
      }
      checkoutKeyRef.current = null; // venta hecha: la proxima lleva codigo nuevo
      if (selectedMethod === "MIXTO" && usd > 0) { try { localStorage.setItem("memberos.pos.cotizacion", String(cotizacion)); } catch {} }
      setLastSale({
        orderId: data.orderId,
        orderNumber: data.orderNumber,
        total: data.total,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        mailSent: !!data.mailSent,
        whatsappSent: !!data.whatsappSent,
      });
      setCart([]);
      setLastScanned(null);
      setShowPaymentModal(false);
      setAppliedCoupon(null);
      setManualDiscountInput("");
      setCustomerName("");
      setCustomerEmail("");
      setCustomerPhone("");
      setClienteSugs([]);
    } catch {
      setCheckoutError(
        "Se perdió la conexión. Podés volver a tocar Cobrar: si la venta ya se había registrado, no se cobra dos veces."
      );
    }
    setCheckingOut(false);
    busyRef.current = false;
  };

  const openSalesModal = async () => {
    setShowSalesModal(true);
    setLoadingSales(true);
    try {
      const res = await fetch("/api/admin/pos/cash-register/sales");
      const data = await res.json();
      setSalesList(data.orders || []);
    } catch {
      setSalesList([]);
    }
    setLoadingSales(false);
  };

  // --- PANTALLA DE CARGA INICIAL ---
  if (cashSession === undefined) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", backgroundColor: "#F4F4F4" }}>
        <p style={{ fontSize: "13px", color: "#737373" }}>Cargando...</p>
      </div>
    );
  }

  // Boton Escanear / camara. En modo lector va arriba (antes de los avisos y la lista de la caja).
  const bloqueEscaneo = (
    !scanning ? (
          <button
            onClick={startScanning}
            className="pos-scan-btn"
            style={{
              padding: "40px",
              fontSize: "20px",
              fontWeight: "700",
              backgroundColor: "#0A0A0A",
              color: "white",
              border: "none",
              borderRadius: "12px",
              cursor: "pointer",
              marginBottom: "20px",
            }}
          >
            📷 Escanear
            {lectorMode && <span style={{ display: "block", fontSize: "12px", fontWeight: 500, opacity: 0.7, marginTop: "4px" }}>se manda a la caja de la compu</span>}
          </button>
        ) : (
          <div style={{ marginBottom: "20px" }}>
            <div id="qr-reader" className="pos-qr" style={{ width: "100%", maxWidth: "400px", borderRadius: "12px", overflow: "hidden" }} />
            <button
              onClick={stopScanning}
              className="pos-stop-btn"
              style={{
                marginTop: "12px",
                padding: "12px 24px",
                fontSize: "14px",
                fontWeight: "600",
                backgroundColor: "white",
                color: "#DC2626",
                border: "1px solid #DC2626",
                borderRadius: "8px",
                cursor: "pointer",
              }}
            >
              Detener camara
            </button>
          </div>
        )
  );

  // --- POS: el escaneo y la consulta de stock funcionan siempre, con o sin caja abierta.
  // Solo cobrar requiere una caja abierta. ---
  return (
    <div style={{ display: "flex", height: "100vh", backgroundColor: "#F4F4F4" }} className="pos-container">
      {/* PANEL ESCANEO */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "24px", overflowY: "auto" }} className="pos-scan-panel">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "20px", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <h1 style={{ fontSize: "22px", fontWeight: "700" }}>Punto de venta</h1>
            {cashSession ? (
              <p style={{ fontSize: "12px", color: "#737373" }}>
                Caja abierta con ${cashSession.openingAmount.toLocaleString("es-AR")} · {cashSession.openedByName}
              </p>
            ) : (
              <p style={{ fontSize: "12px", color: "#D97706" }}>
                Caja cerrada · podés escanear para ver stock, pero para cobrar hay que abrirla
              </p>
            )}
          </div>
          {cashSession ? (
            <div className="pos-actions" style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={openSalesModal}
                style={{ padding: "8px 14px", fontSize: "12px", fontWeight: "600", backgroundColor: "white", color: "#0A0A0A", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}
              >
                <span className="pos-long">Ventas del turno</span><span className="pos-short">🧾 Ventas</span>
              </button>
              <button
                onClick={() => { setMovError(""); setMovOk(""); setShowMovModal(true); }}
                style={{ padding: "8px 14px", fontSize: "12px", fontWeight: "600", backgroundColor: "white", color: "#0A0A0A", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}
              >
                <span className="pos-long">Retiro / gasto</span><span className="pos-short">💸 Retiro</span>
              </button>
              <button
                onClick={openCloseModal}
                style={{ padding: "8px 14px", fontSize: "12px", fontWeight: "600", backgroundColor: "white", color: "#0A0A0A", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}
              >
                <span className="pos-long">Cerrar caja</span><span className="pos-short">🔒 Cerrar</span>
              </button>
            </div>
          ) : (
            <button
              onClick={() => { setOpenCashError(""); setShowOpenModal(true); }}
              style={{ padding: "8px 14px", fontSize: "12px", fontWeight: "600", backgroundColor: "#0A0A0A", color: "white", border: "none", borderRadius: "8px", cursor: "pointer" }}
            >
              Abrir caja
            </button>
          )}
        </div>

        {cajaVieja && cashSession && (
          <div role="alert" style={{ backgroundColor: "white", border: "1px solid #0A0A0A", borderRadius: "8px", padding: "12px 14px", marginBottom: "12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", fontSize: "13px" }}>
            <span><b>La caja quedó abierta desde el {diaAR(cashSession.openedAt)}.</b> Cerrala y abrí una nueva para que las ventas de hoy queden aparte.</span>
            <button onClick={openCloseModal}
              style={{ padding: "10px 14px", fontSize: "12px", fontWeight: "600", backgroundColor: "#0A0A0A", color: "white", border: "none", borderRadius: "8px", cursor: "pointer", whiteSpace: "nowrap" }}>
              Cerrar caja
            </button>
          </div>
        )}
        {movOk && (
          <div style={{ backgroundColor: "#F4F4F4", border: "1px solid #E8E8E8", borderRadius: "8px", padding: "10px 14px", marginBottom: "12px", display: "flex", justifyContent: "space-between", fontSize: "13px" }}>
            <span>✓ {movOk}</span>
            <button onClick={() => setMovOk("")} style={{ background: "none", border: "none", cursor: "pointer", fontSize: "16px" }}>×</button>
          </div>
        )}
        {/* Celu / iPad como lector: este aparato manda lo que escanea a la caja de la compu */}
        {cashSession && (
          <div className="pos-mode-seg" role="tablist">
            <button role="tab" aria-selected={!lectorMode} className={!lectorMode ? "on" : ""} onClick={() => lectorMode && toggleLector()}>🛒 Cobrar acá</button>
            <button role="tab" aria-selected={lectorMode} className={lectorMode ? "on" : ""} onClick={() => !lectorMode && toggleLector()}>📱 Lector para la compu</button>
          </div>
        )}
        {cashSession && (
          <div className="pos-desktop-only" style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>
            <button onClick={toggleLector}
              style={{ padding: "8px 12px", fontSize: "12px", fontWeight: 600, borderRadius: "999px", cursor: "pointer", border: "1px solid " + (lectorMode ? "#0A0A0A" : "#E8E8E8"), backgroundColor: lectorMode ? "#0A0A0A" : "white", color: lectorMode ? "white" : "#0A0A0A" }}>
              📱 {lectorMode ? "Usando como lector (toca para salir)" : "Usar como lector"}
            </button>
            <button onClick={toggleRecibir}
              style={{ padding: "8px 12px", fontSize: "12px", fontWeight: 600, borderRadius: "999px", cursor: "pointer", border: "1px solid " + (recibirCelu ? "#16A34A" : "#E8E8E8"), backgroundColor: recibirCelu ? "#DCFCE7" : "white", color: recibirCelu ? "#166534" : "#0A0A0A" }}>
              💻 {recibirCelu ? "Recibiendo del celu/iPad ●" : "Recibir del celu/iPad"}
            </button>
            <a href="/admin/pos/pantalla" target="_blank" rel="noopener noreferrer" title="Abrila en el iPad del mostrador"
              style={{ padding: "8px 12px", fontSize: "12px", fontWeight: 600, borderRadius: "999px", border: "1px solid #E8E8E8", backgroundColor: "white", color: "#0A0A0A", textDecoration: "none" }}>
              🖥 Pantalla del cliente
            </a>
          </div>
        )}
        {/* En modo lector la camara va arriba de todo: se ve sin deslizar */}
        {lectorMode && bloqueEscaneo}
        {lectorMode && (
          <div style={{ marginBottom: "12px" }}>
            <div style={{ backgroundColor: "#0A0A0A", color: "white", borderRadius: "8px", padding: "12px 14px", fontSize: "13px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", alignItems: "center" }}>
                <span><b>Modo lector.</b> Lo que escanees acá aparece en la caja de la compu.</span>
                <span style={{ whiteSpace: "nowrap", fontSize: "12px", fontWeight: 600, color: cajaRemota?.online ? "#4ADE80" : "#FBBF24" }}>
                  {cajaRemota === null ? "…" : cajaRemota.online ? "● Caja conectada" : "⚠ La compu no está recibiendo"}
                </span>
              </div>
              {cajaRemota && !cajaRemota.online && (
                <div style={{ marginTop: "6px", fontSize: "12px", color: "#FDE68A" }}>En la compu, entrá a la caja y tocá “💻 Recibir del celu/iPad”.</div>
              )}
              {lectorMsg && <div style={{ marginTop: "8px", fontSize: "14px", fontWeight: 600 }}>{lectorMsg}</div>}
            </div>

            {lectorLast && (
              <div style={{ backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "8px", padding: "12px 14px", marginTop: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "14px", fontWeight: 600 }}>{lectorLast.name}</span>
                  <button onClick={deshacerUltimo} style={{ padding: "8px 12px", fontSize: "12px", fontWeight: 600, border: "1px solid #FCA5A5", color: "#B91C1C", backgroundColor: "white", borderRadius: "8px", cursor: "pointer", whiteSpace: "nowrap" }}>↩ Deshacer</button>
                </div>
                {lectorLast.stock <= 2 && (
                  <div style={{ margin: "8px 0 4px", padding: "8px 10px", borderRadius: "8px", fontSize: "13px", fontWeight: 700,
                    backgroundColor: lectorLast.stock <= 1 ? "#FEE2E2" : "#FEF3C7", color: lectorLast.stock <= 1 ? "#B91C1C" : "#92400E" }}>
                    {lectorLast.stock <= 0 ? "⚠ Sin stock en el sistema" : lectorLast.stock === 1 ? "🔥 ¡Última unidad de este talle!" : "Quedan 2 de este talle"}
                  </div>
                )}
                <p style={{ fontSize: "12px", color: "#737373", margin: "4px 0 8px" }}>Talle {lectorLast.size} · {lectorLast.stock} en stock. Tocá otro talle para cambiarlo:</p>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {lectorLast.allVariants.map((v) => (
                    <button key={v.id} onClick={() => cambiarTalleLector(v)} disabled={v.stock <= 0 && v.id !== lectorLast.variantId}
                      style={{ minWidth: "52px", padding: "8px 10px", borderRadius: "8px", fontSize: "13px", fontWeight: 600, cursor: v.stock > 0 ? "pointer" : "not-allowed",
                        border: "1px solid " + (v.id === lectorLast.variantId ? "#0A0A0A" : "#E8E8E8"), backgroundColor: v.id === lectorLast.variantId ? "#0A0A0A" : "white",
                        color: v.id === lectorLast.variantId ? "white" : v.stock > 0 ? "#0A0A0A" : "#D4D4D4" }}>
                      {v.size}<div style={{ fontSize: "10px", fontWeight: 400 }}>{v.stock > 0 ? v.stock + " u." : "sin stock"}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {cajaRemota?.online && (
              <div style={{ backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "8px", padding: "12px 14px", marginTop: "8px" }}>
                <p style={{ fontSize: "11px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#737373", marginBottom: "6px" }}>
                  En la caja · {cajaRemota.items.reduce((a, i) => a + i.qty, 0)} prendas · ${Math.round(cajaRemota.total).toLocaleString("es-AR")}
                </p>
                {cajaRemota.items.length === 0 && <p style={{ fontSize: "13px", color: "#A3A3A3" }}>Vacía</p>}
                {cajaRemota.items.map((i, k) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", padding: "3px 0" }}>
                    <span>{i.qty > 1 ? i.qty + "× " : ""}{i.name} · {i.size}</span>
                    <span style={{ color: "#737373" }}>${Math.round(i.price * i.qty).toLocaleString("es-AR")}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {lastSale && (
          <div style={{ backgroundColor: "#DCFCE7", border: "1px solid #16A34A", borderRadius: "8px", padding: "12px 16px", marginBottom: "16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
            <p style={{ fontSize: "13px", color: "#16A34A", fontWeight: "600" }}>
              Venta #{lastSale.orderNumber} cobrada · ${lastSale.total.toLocaleString("es-AR")}
              {(lastSale.mailSent || lastSale.whatsappSent) && (
                <span style={{ display: "block", fontWeight: "400", fontSize: "12px", marginTop: "2px" }}>
                  ✓ Comprobante enviado por {[lastSale.mailSent && "mail", lastSale.whatsappSent && "WhatsApp"].filter(Boolean).join(" y ")}
                </span>
              )}
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexShrink: 0 }}>
              <a
                href={"/admin/pos/receipt/" + lastSale.orderId + "?print=1"}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: "12px", fontWeight: "600", color: "#16A34A", textDecoration: "underline" }}
              >
                Ver comprobante
              </a>
              {lastSale.customerPhone && (
                <a
                  href={buildWhatsappLink(
                    lastSale.customerPhone,
                    "Hola" + (lastSale.customerName ? " " + lastSale.customerName.split(" ")[0] : "") +
                      "! Te paso el comprobante de tu compra en Member Club: " +
                      (process.env.NEXT_PUBLIC_URL || window.location.origin) + "/receipt/" + lastSale.orderId
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: "12px", fontWeight: "600", color: "#16A34A", textDecoration: "underline" }}
                >
                  {lastSale.whatsappSent ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
                </a>
              )}
              <button onClick={() => setLastSale(null)} style={{ background: "none", border: "none", color: "#16A34A", cursor: "pointer", fontSize: "16px" }}>×</button>
            </div>
          </div>
        )}

        {!lectorMode && bloqueEscaneo}

        <input
          ref={usbScanRef}
          type="text"
          value={usbScanInput}
          onChange={(e) => setUsbScanInput(e.target.value)}
          onKeyDown={handleUsbScanKeyDown}
          placeholder="Lector de código de barras/QR (USB) — hacé click acá y escaneá"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="pos-desktop-only"
          style={{ width: "100%", maxWidth: "400px", padding: "12px 14px", fontSize: "13px", border: "1px dashed #A3A3A3", borderRadius: "8px", boxSizing: "border-box", marginBottom: "10px", color: "#525252" }}
        />

        <div style={{ position: "relative", marginBottom: "16px" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Buscar producto por nombre..."
            style={{ width: "100%", maxWidth: "400px", padding: "12px 14px", fontSize: "14px", border: "1px solid #E8E8E8", borderRadius: "8px", boxSizing: "border-box" }}
          />
          {searchQuery.trim().length >= 2 && (
            <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, maxWidth: "400px", backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "8px", boxShadow: "0 4px 12px rgba(0,0,0,0.1)", zIndex: 20, maxHeight: "320px", overflowY: "auto" }}>
              {searching ? (
                <p style={{ padding: "12px", fontSize: "13px", color: "#737373" }}>Buscando...</p>
              ) : searchResults && searchResults.length > 0 ? (
                searchResults.map((p) => (
                  <button
                    key={p.productId}
                    onClick={() => selectSearchProduct(p)}
                    style={{ display: "flex", gap: "10px", width: "100%", padding: "10px 12px", border: "none", borderBottom: "1px solid #F4F4F4", background: "white", cursor: "pointer", textAlign: "left" }}
                  >
                    {p.image ? (
                      <img src={p.image} alt={p.name} style={{ width: "36px", height: "36px", objectFit: "cover", borderRadius: "6px", flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: "36px", height: "36px", backgroundColor: "#F4F4F4", borderRadius: "6px", flexShrink: 0 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: "12px", fontWeight: "600" }}>{p.name}</p>
                      <p style={{ fontSize: "11px", color: "#737373" }}>{p.brand} · ${p.price.toLocaleString("es-AR")}</p>
                    </div>
                  </button>
                ))
              ) : searchResults ? (
                <p style={{ padding: "12px", fontSize: "13px", color: "#737373" }}>Sin resultados</p>
              ) : null}
            </div>
          )}
        </div>

        {error && (
          <p style={{ color: "#DC2626", fontSize: "14px", marginBottom: "16px", padding: "12px", backgroundColor: "#FEE2E2", borderRadius: "8px" }}>
            {error}
          </p>
        )}

        {loading && <p style={{ fontSize: "13px", color: "#737373" }}>Buscando producto...</p>}

        {/* Tarjeta del ultimo producto escaneado — el key fuerza que se vuelva a montar
            en cada scan (incluso del mismo producto) para repetir la animacion de flash */}
        {lastScanned && !loading && (
          <div
            key={lastScanned.variantId + "-" + scanFlash}
            className="scan-flash"
            style={{ backgroundColor: "white", borderRadius: "12px", padding: "16px", boxShadow: "0 2px 8px rgba(0,0,0,0.08)" }}
          >
            <div style={{ display: "flex", gap: "16px", marginBottom: "16px" }}>
              {lastScanned.image ? (
                <img src={lastScanned.image} alt={lastScanned.name} style={{ width: "80px", height: "80px", objectFit: "cover", borderRadius: "8px" }} />
              ) : (
                <div style={{ width: "80px", height: "80px", backgroundColor: "#F4F4F4", borderRadius: "8px" }} />
              )}
              <div>
                <p style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em" }}>{lastScanned.brand}</p>
                <p style={{ fontSize: "16px", fontWeight: "700", marginBottom: "4px" }}>{lastScanned.name}</p>
                <p style={{ fontSize: "13px", color: "#737373" }}>
                  {lastScanned.colorName ? lastScanned.colorName : ""}
                </p>
                <p style={{ fontSize: "16px", fontWeight: "700", marginTop: "4px" }}>
                  ${lastScanned.price.toLocaleString("es-AR")}
                </p>
              </div>
            </div>
            {lastScanned.stock <= 2 && (
              <div style={{ marginBottom: "12px", padding: "10px 12px", borderRadius: "10px", fontSize: "14px", fontWeight: 700,
                backgroundColor: lastScanned.stock <= 1 ? "#FEE2E2" : "#FEF3C7", color: lastScanned.stock <= 1 ? "#B91C1C" : "#92400E" }}>
                {lastScanned.stock <= 0 ? "⚠ Sin stock en el sistema para el talle " + lastScanned.size : lastScanned.stock === 1 ? "🔥 ¡Última unidad del talle " + lastScanned.size + "!" : "Quedan 2 del talle " + lastScanned.size}
              </div>
            )}

            {/* Desglose de todos los talles del modelo — clickeables para corregir el talle */}
            <p style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>
              Talles disponibles
            </p>
            <p style={{ fontSize: "11px", color: "#A3A3A3", marginBottom: "8px" }}>
              Tocá otro talle si el cliente se lleva uno distinto al escaneado
            </p>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {lastScanned.allVariants.map((v) => {
                const isSelected = v.id === lastScanned.variantId;
                return (
                  <button
                    key={v.id}
                    onClick={() => switchToSize(v)}
                    style={{
                      padding: "8px 12px",
                      borderRadius: "8px",
                      border: isSelected ? "2px solid #0A0A0A" : "1px solid #E8E8E8",
                      backgroundColor: isSelected ? "#0A0A0A" : "white",
                      color: isSelected ? "white" : "#0A0A0A",
                      textAlign: "center",
                      minWidth: "56px",
                      cursor: "pointer",
                    }}
                  >
                    <p style={{ fontSize: "13px", fontWeight: "700" }}>{v.size}</p>
                    <p style={{ fontSize: "10px", color: isSelected ? "rgba(255,255,255,0.7)" : (v.stock > 0 ? "#16A34A" : "#DC2626") }}>
                      Stock {v.stock}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* CELU: barra fija abajo, siempre a mano del pulgar */}
      {lectorMode ? (
        cashSession && (
          <div className="pos-mobile-bar">
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: "12px", color: cajaRemota?.online ? "#16A34A" : "#D97706", fontWeight: 600 }}>
                {cajaRemota?.online ? "● Caja conectada" : "⚠ La compu no recibe"}
              </p>
              <p style={{ fontSize: "15px", fontWeight: 700 }}>
                En la caja: {cajaRemota?.items.reduce((a, i) => a + i.qty, 0) || 0} · ${Math.round(cajaRemota?.total || 0).toLocaleString("es-AR")}
              </p>
            </div>
            <button onClick={startScanning} disabled={scanning} style={{ padding: "14px 18px", fontSize: "14px", fontWeight: 700, backgroundColor: "#0A0A0A", color: "white", border: "none", borderRadius: "12px", opacity: scanning ? 0.4 : 1 }}>📷 Escanear</button>
          </div>
        )
      ) : (
        <div className="pos-mobile-bar">
          <button onClick={() => document.getElementById("pos-carrito")?.scrollIntoView({ behavior: "smooth" })} style={{ flex: 1, minWidth: 0, textAlign: "left", background: "none", border: "none", padding: 0 }}>
            <p style={{ fontSize: "12px", color: "#737373" }}>Carrito ({cart.reduce((a, i) => a + i.qty, 0)}) · ver ↓</p>
            <p style={{ fontSize: "17px", fontWeight: 700 }}>${Math.round(total).toLocaleString("es-AR")}</p>
          </button>
          <button onClick={() => openPaymentModal()} disabled={cart.length === 0}
            style={{ padding: "14px 24px", fontSize: "15px", fontWeight: 700, borderRadius: "12px", border: "none", backgroundColor: cart.length ? "#0A0A0A" : "#E8E8E8", color: cart.length ? "white" : "#A3A3A3" }}>
            Cobrar
          </button>
        </div>
      )}

      {/* PANEL CARRITO */}
      <div id="pos-carrito" style={{ width: "380px", backgroundColor: "white", borderLeft: "1px solid #E8E8E8", display: "flex", flexDirection: "column" }} className={"pos-cart-panel" + (lectorMode ? " pos-cart-lector" : "")}>
        <div style={{ padding: "20px", borderBottom: "1px solid #E8E8E8" }}>
          <h2 style={{ fontSize: "16px", fontWeight: "700" }}>Carrito ({cart.length})</h2>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "12px" }}>
          {cart.length === 0 ? (
            <p style={{ fontSize: "13px", color: "#A3A3A3", textAlign: "center", marginTop: "40px" }}>
              Escaneá un producto para empezar
            </p>
          ) : (
            cart.map((item) => (
              <CartRow key={item.variantId} item={item} onQty={(q) => updateQty(item.variantId, q)} onRemove={() => removeFromCart(item.variantId)} />
            ))
          )}
        </div>
        <div style={{ padding: "20px", borderTop: "1px solid #E8E8E8" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "16px" }}>
            <span style={{ fontSize: "14px", fontWeight: "600" }}>Total</span>
            <span style={{ fontSize: "20px", fontWeight: "700" }}>${total.toLocaleString("es-AR")}</span>
          </div>
          <button
            onClick={() => openPaymentModal()}
            disabled={cart.length === 0}
            style={{
              width: "100%",
              padding: "16px",
              fontSize: "14px",
              fontWeight: "700",
              backgroundColor: cart.length === 0 ? "#E8E8E8" : "#0A0A0A",
              color: cart.length === 0 ? "#A3A3A3" : "white",
              border: "none",
              borderRadius: "8px",
              cursor: cart.length === 0 ? "not-allowed" : "pointer",
            }}
          >
            Cobrar
          </button>
        </div>
      </div>

      {/* MODAL DE COBRO */}
      {showPaymentModal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: "16px" }}>
          {/* Con scroll: con cupon + descuento + datos del cliente queda mas alto que la pantalla. */}
          <div style={{ backgroundColor: "white", borderRadius: "12px", padding: "24px", width: "100%", maxWidth: "380px", maxHeight: "calc(100dvh - 32px)", overflowY: "auto", overscrollBehavior: "contain" }}>
            <h2 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "4px" }}>Cobrar ${totalToCharge.toLocaleString("es-AR")}</h2>
            <p style={{ fontSize: "13px", color: "#737373", marginBottom: "16px" }}>Elegi el metodo de pago</p>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "16px" }}>
              {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((method) => (
                <button
                  key={method}
                  onClick={() => setSelectedMethod(method)}
                  style={{
                    padding: "14px",
                    fontSize: "14px",
                    fontWeight: "600",
                    borderRadius: "8px",
                    border: selectedMethod === method ? "2px solid #0A0A0A" : "1px solid #E8E8E8",
                    backgroundColor: selectedMethod === method ? "#0A0A0A" : "white",
                    color: selectedMethod === method ? "white" : "#0A0A0A",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  {PAYMENT_LABELS[method]}
                </button>
              ))}
              <button
                onClick={() => setSelectedMethod("MIXTO")}
                style={{
                  padding: "14px",
                  fontSize: "14px",
                  fontWeight: "600",
                  borderRadius: "8px",
                  border: selectedMethod === "MIXTO" ? "2px solid #0A0A0A" : "1px dashed #D1D1D1",
                  backgroundColor: selectedMethod === "MIXTO" ? "#0A0A0A" : "white",
                  color: selectedMethod === "MIXTO" ? "white" : "#0A0A0A",
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                Dividir pago <span style={{ fontWeight: 400, opacity: 0.7 }}>o dólares</span>
              </button>
            </div>

            {/* Tipo de tarjeta: obligatorio si se paga con tarjeta (sola o en el pago dividido) */}
            {necesitaTipoTarjeta && (
              <div style={{ marginBottom: "16px" }}>
                <p style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
                  Tarjeta {!cardType && <span style={{ color: "#D97706", textTransform: "none", letterSpacing: 0 }}>· elegí una</span>}
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>
                  {CARD_TYPES.map((t) => (
                    <button key={t} onClick={() => setCardType(t)}
                      style={{ padding: "12px 6px", fontSize: "13px", fontWeight: 600, borderRadius: "8px", cursor: "pointer", lineHeight: 1.2,
                        border: cardType === t ? "2px solid #0A0A0A" : "1px solid #E8E8E8", backgroundColor: cardType === t ? "#0A0A0A" : "white", color: cardType === t ? "white" : "#0A0A0A" }}>
                      {CARD_BUTTONS[t]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedMethod === "MIXTO" && (
              <div style={{ border: "1px solid #E8E8E8", borderRadius: "10px", padding: "12px", marginBottom: "16px" }}>
                <p style={{ fontSize: "12px", color: "#737373", marginBottom: "10px" }}>
                  Carga cuanto paga con cada medio. &quot;Resto&quot; completa lo que falta.
                </p>
                {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
                  <div key={m} style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                    <span style={{ width: "96px", fontSize: "13px", fontWeight: "600", flexShrink: 0 }}>{PAYMENT_LABELS[m]}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={splitInputs[m]}
                      onChange={(e) => setSplitInputs((prev) => ({ ...prev, [m]: e.target.value }))}
                      placeholder="$0"
                      style={{ flex: 1, minWidth: 0, padding: "10px 12px", fontSize: "14px", border: "1px solid #E8E8E8", borderRadius: "8px", boxSizing: "border-box" }}
                    />
                    <button
                      onClick={() => fillSplitRest(m)}
                      style={{ padding: "10px 10px", fontSize: "11px", fontWeight: "700", backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer", flexShrink: 0 }}
                    >
                      Resto
                    </button>
                  </div>
                ))}
                <div style={{ borderTop: "1px solid #F4F4F4", paddingTop: "10px", marginBottom: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ width: "96px", fontSize: "13px", fontWeight: "600", flexShrink: 0 }}>Dólares</span>
                    <input type="number" inputMode="decimal" value={usdInput} onChange={(e) => setUsdInput(e.target.value)} placeholder="US$0" aria-label="Dólares billete"
                      style={{ flex: 1, minWidth: 0, padding: "10px 12px", fontSize: "14px", border: "1px solid #E8E8E8", borderRadius: "8px", boxSizing: "border-box" }} />
                  </div>
                  {usd > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "8px" }}>
                      <span style={{ width: "96px", fontSize: "13px", color: "#737373", flexShrink: 0 }}>Dólar a</span>
                      <input type="number" inputMode="decimal" value={cotizacionInput} onChange={(e) => setCotizacionInput(e.target.value)} placeholder="$ por dólar" aria-label="Cotización del dólar"
                        style={{ flex: 1, minWidth: 0, padding: "10px 12px", fontSize: "14px", border: "1px solid " + (cotizacion > 0 ? "#E8E8E8" : "#D97706"), borderRadius: "8px", boxSizing: "border-box" }} />
                    </div>
                  )}
                  {usdEnPesos > 0 && <p style={{ fontSize: "12px", color: "#737373", marginTop: "6px", textAlign: "right" }}>{usdTxt(usd)} = ${usdEnPesos.toLocaleString("es-AR")}</p>}
                </div>
                <div
                  style={{
                    marginTop: "4px",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: "600",
                    backgroundColor: splitReady ? "#DCFCE7" : "#FEF3C7",
                    color: splitReady ? "#16A34A" : "#92400E",
                  }}
                >
                  {usd > 0 && !cotizacion
                    ? "Poné a cuánto tomás el dólar"
                    : vueltoPesos > 0
                    ? "Dale de vuelto $" + Math.round(vueltoPesos).toLocaleString("es-AR") + " en pesos"
                    : splitReady
                    ? "Suma justo $" + Math.round(totalToCharge).toLocaleString("es-AR")
                    : splitRemaining > 1
                    ? "Faltan $" + Math.round(splitRemaining).toLocaleString("es-AR")
                    : splitRemaining < -1
                    ? "Te pasaste por $" + Math.round(-splitRemaining).toLocaleString("es-AR")
                    : "Carga al menos dos medios"}
                </div>
              </div>
            )}

            <div style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em" }}>Cupon (opcional)</label>
              {appliedCoupon ? (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "6px", padding: "10px 12px", backgroundColor: "#DCFCE7", borderRadius: "8px" }}>
                  <span style={{ fontSize: "13px", fontWeight: "600", color: "#16A34A" }}>
                    {appliedCoupon.code} · -${appliedCoupon.discountAmount.toLocaleString("es-AR")}
                  </span>
                  <button onClick={removeCoupon} style={{ background: "none", border: "none", color: "#16A34A", cursor: "pointer", fontSize: "16px" }}>×</button>
                </div>
              ) : (
                <div style={{ display: "flex", gap: "8px", marginTop: "6px" }}>
                  <input
                    type="text"
                    value={couponCodeInput}
                    onChange={(e) => setCouponCodeInput(e.target.value)}
                    placeholder="CODIGO"
                    style={{ flex: 1, padding: "10px 12px", fontSize: "13px", border: "1px solid #E8E8E8", borderRadius: "8px", textTransform: "uppercase", boxSizing: "border-box", minWidth: 0 }}
                  />
                  <button
                    onClick={applyCoupon}
                    disabled={applyingCoupon || !couponCodeInput.trim()}
                    style={{ padding: "10px 14px", fontSize: "12px", fontWeight: "600", backgroundColor: "white", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: applyingCoupon ? "default" : "pointer", flexShrink: 0 }}
                  >
                    {applyingCoupon ? "..." : "Aplicar"}
                  </button>
                </div>
              )}
              {couponError && <p style={{ color: "#DC2626", fontSize: "12px", marginTop: "6px" }}>{couponError}</p>}
            </div>

            <div style={{ marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em" }}>Descuento manual (opcional)</label>
                <div style={{ display: "flex", gap: "4px" }}>
                  <button
                    onClick={() => setManualDiscountMode("PERCENT")}
                    style={{
                      padding: "3px 10px",
                      fontSize: "11px",
                      fontWeight: "700",
                      borderRadius: "6px",
                      border: manualDiscountMode === "PERCENT" ? "1px solid #0A0A0A" : "1px solid #E8E8E8",
                      backgroundColor: manualDiscountMode === "PERCENT" ? "#0A0A0A" : "white",
                      color: manualDiscountMode === "PERCENT" ? "white" : "#737373",
                      cursor: "pointer",
                    }}
                  >
                    %
                  </button>
                  <button
                    onClick={() => setManualDiscountMode("AMOUNT")}
                    style={{
                      padding: "3px 10px",
                      fontSize: "11px",
                      fontWeight: "700",
                      borderRadius: "6px",
                      border: manualDiscountMode === "AMOUNT" ? "1px solid #0A0A0A" : "1px solid #E8E8E8",
                      backgroundColor: manualDiscountMode === "AMOUNT" ? "#0A0A0A" : "white",
                      color: manualDiscountMode === "AMOUNT" ? "white" : "#737373",
                      cursor: "pointer",
                    }}
                  >
                    $
                  </button>
                </div>
              </div>
              <input
                type="number"
                inputMode="decimal"
                value={manualDiscountInput}
                onChange={(e) => setManualDiscountInput(e.target.value)}
                placeholder={manualDiscountMode === "PERCENT" ? "0%" : "$0"}
                style={{ width: "100%", padding: "10px 12px", fontSize: "14px", border: "1px solid #E8E8E8", borderRadius: "8px", marginTop: "6px", boxSizing: "border-box" }}
              />
            </div>

            {discountAmount > 0 && (
              <div style={{ backgroundColor: "#F4F4F4", borderRadius: "8px", padding: "12px", marginBottom: "16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "4px" }}>
                  <span>Subtotal</span>
                  <span>${total.toLocaleString("es-AR")}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "4px", color: "#DC2626" }}>
                  <span>Descuento ({discountPercent}%)</span>
                  <span>-${discountAmount.toLocaleString("es-AR")}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "14px", fontWeight: "700", paddingTop: "6px", borderTop: "1px solid #E8E8E8" }}>
                  <span>Total a cobrar</span>
                  <span>${totalToCharge.toLocaleString("es-AR")}</span>
                </div>
              </div>
            )}

            <div style={{ marginBottom: "16px" }}>
              <label htmlFor="nota-venta" style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em" }}>Nota (opcional, no la ve el cliente)</label>
              <textarea id="nota-venta" value={notaInput} onChange={(e) => setNotaInput(e.target.value)} rows={2} maxLength={500} placeholder="Ej: pasa mañana a cambiar el talle"
                style={{ width: "100%", padding: "10px 12px", fontSize: "14px", fontFamily: "inherit", border: "1px solid #E8E8E8", borderRadius: "8px", marginTop: "6px", boxSizing: "border-box", resize: "vertical", display: "block" }} />
            </div>

            <div style={{ marginBottom: "16px" }}>
              {!showCustomerFields ? (
                <button
                  onClick={() => setShowCustomerFields(true)}
                  style={{ background: "none", border: "none", color: "#0A0A0A", fontSize: "12px", fontWeight: "600", cursor: "pointer", padding: 0, textDecoration: "underline" }}
                >
                  + Agregar datos del cliente (opcional)
                </button>
              ) : (
                <div style={{ border: "1px solid #E8E8E8", borderRadius: "8px", padding: "12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                    <label style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em" }}>Datos del cliente (opcional)</label>
                    <button onClick={() => setShowCustomerFields(false)} style={{ background: "none", border: "none", color: "#737373", cursor: "pointer", fontSize: "14px" }}>×</button>
                  </div>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => { setCustomerName(e.target.value); buscarCliente(e.target.value); }}
                    placeholder="Nombre y apellido"
                    style={{ width: "100%", padding: "10px 12px", fontSize: "13px", border: "1px solid #E8E8E8", borderRadius: "8px", marginBottom: "8px", boxSizing: "border-box" }}
                  />
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => { setCustomerEmail(e.target.value); buscarCliente(e.target.value); }}
                    placeholder="Email"
                    style={{ width: "100%", padding: "10px 12px", fontSize: "13px", border: "1px solid #E8E8E8", borderRadius: "8px", marginBottom: "8px", boxSizing: "border-box" }}
                  />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => { setCustomerPhone(e.target.value); buscarCliente(e.target.value); }}
                    placeholder="Telefono"
                    style={{ width: "100%", padding: "10px 12px", fontSize: "13px", border: "1px solid #E8E8E8", borderRadius: "8px", boxSizing: "border-box" }}
                  />
                  {clienteSugs.length > 0 && (
                    <div style={{ marginTop: "8px", border: "1px solid #E8E8E8", borderRadius: "8px", overflow: "hidden" }}>
                      <p style={{ fontSize: "11px", color: "#737373", padding: "8px 10px 4px" }}>¿Es alguno de estos clientes?</p>
                      {clienteSugs.map((c) => (
                        <button key={c.email} onClick={() => elegirCliente(c)}
                          style={{ display: "block", width: "100%", textAlign: "left", padding: "10px", border: "none", borderTop: "1px solid #F4F4F4", background: "white", cursor: "pointer" }}>
                          <span style={{ fontSize: "13px", fontWeight: 600 }}>{c.firstName} {c.lastName}</span>
                          <span style={{ display: "block", fontSize: "12px", color: "#737373" }}>{c.email}{c.phone ? " · " + c.phone : ""}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {checkoutError && (
              <p style={{ color: "#DC2626", fontSize: "13px", marginBottom: "16px", padding: "10px", backgroundColor: "#FEE2E2", borderRadius: "8px" }}>
                {checkoutError}
              </p>
            )}

            {/* Botones fijos abajo: siempre a la vista aunque se scrollee */}
            <div style={{ display: "flex", gap: "8px", position: "sticky", bottom: "-24px", backgroundColor: "white", padding: "12px 0 24px", marginBottom: "-24px", borderTop: "1px solid #F4F4F4" }}>
              <button
                onClick={() => setShowPaymentModal(false)}
                disabled={checkingOut}
                style={{ flex: 1, padding: "12px", fontSize: "13px", fontWeight: "600", backgroundColor: "white", color: "#737373", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}
              >
                Cancelar
              </button>
              <button
                onClick={confirmCheckout}
                disabled={!canConfirm || checkingOut}
                style={{
                  flex: 2,
                  padding: "12px",
                  fontSize: "13px",
                  fontWeight: "700",
                  backgroundColor: !canConfirm || checkingOut ? "#E8E8E8" : "#0A0A0A",
                  color: !canConfirm || checkingOut ? "#A3A3A3" : "white",
                  border: "none",
                  borderRadius: "8px",
                  cursor: !canConfirm || checkingOut ? "not-allowed" : "pointer",
                }}
              >
                {checkingOut ? "Procesando..." : "Confirmar cobro"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE APERTURA DE CAJA */}
      {showOpenModal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: "16px" }}>
          <div style={{ backgroundColor: "white", borderRadius: "12px", padding: "24px", width: "100%", maxWidth: "360px", maxHeight: "calc(100dvh - 32px)", overflowY: "auto" }}>
            <h2 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "6px" }}>Abrir caja</h2>
            <p style={{ fontSize: "13px", color: "#737373", marginBottom: "20px" }}>
              Ingresa el monto de efectivo inicial para poder cobrar.
            </p>
            <label style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em" }}>Monto inicial</label>
            <input
              type="number"
              inputMode="decimal"
              value={openingAmountInput}
              onChange={(e) => setOpeningAmountInput(e.target.value)}
              placeholder="0"
              style={{ width: "100%", padding: "12px", fontSize: "18px", fontWeight: "700", border: "1px solid #E8E8E8", borderRadius: "8px", marginTop: "6px", marginBottom: "16px" }}
            />
            {openCashError && (
              <p style={{ color: "#DC2626", fontSize: "13px", marginBottom: "16px" }}>{openCashError}</p>
            )}
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={() => setShowOpenModal(false)}
                disabled={openingCash}
                style={{ flex: 1, padding: "12px", fontSize: "13px", fontWeight: "600", backgroundColor: "white", color: "#737373", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}
              >
                Cancelar
              </button>
              <button
                onClick={openCashRegister}
                disabled={openingCash}
                style={{
                  flex: 2,
                  padding: "12px",
                  fontSize: "13px",
                  fontWeight: "700",
                  backgroundColor: "#0A0A0A",
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  cursor: openingCash ? "default" : "pointer",
                  opacity: openingCash ? 0.6 : 1,
                }}
              >
                {openingCash ? "Abriendo..." : "Abrir caja"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE RETIRO / GASTO / INGRESO */}
      {showMovModal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: "16px" }}>
          <div style={{ backgroundColor: "white", borderRadius: "12px", padding: "24px", width: "100%", maxWidth: "380px", maxHeight: "calc(100dvh - 32px)", overflowY: "auto" }}>
            <h2 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "4px" }}>Movimiento de efectivo</h2>
            <p style={{ fontSize: "13px", color: "#737373", marginBottom: "16px" }}>Se descuenta (o suma) del efectivo esperado al cerrar la caja.</p>
            <div style={{ display: "flex", gap: "6px", marginBottom: "14px" }}>
              {(["RETIRO", "GASTO", "INGRESO"] as const).map((t) => (
                <button key={t} onClick={() => setMovType(t)}
                  style={{ flex: 1, padding: "10px", fontSize: "13px", fontWeight: 600, borderRadius: "8px", cursor: "pointer", border: "1px solid " + (movType === t ? "#0A0A0A" : "#E8E8E8"), backgroundColor: movType === t ? "#0A0A0A" : "white", color: movType === t ? "white" : "#0A0A0A" }}>
                  {t === "RETIRO" ? "Retiro" : t === "GASTO" ? "Gasto" : "Ingreso"}
                </button>
              ))}
            </div>
            <label style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em" }}>Monto</label>
            <input type="number" inputMode="decimal" value={movAmount} onChange={(e) => setMovAmount(e.target.value)} placeholder="$"
              style={{ width: "100%", padding: "12px", fontSize: "16px", border: "1px solid #E8E8E8", borderRadius: "8px", margin: "6px 0 12px", boxSizing: "border-box" }} />
            <label style={{ fontSize: "11px", color: "#A3A3A3", textTransform: "uppercase", letterSpacing: "0.06em" }}>Motivo</label>
            <input value={movNote} onChange={(e) => setMovNote(e.target.value)}
              placeholder={movType === "GASTO" ? "Ej: bolsas, limpieza, delivery" : movType === "INGRESO" ? "Ej: cambio que trajo Tommy" : "Ej: retiro de Tommy, depósito"}
              style={{ width: "100%", padding: "12px", fontSize: "15px", border: "1px solid #E8E8E8", borderRadius: "8px", margin: "6px 0 12px", boxSizing: "border-box" }} />
            {movError && <p style={{ color: "#DC2626", fontSize: "13px", marginBottom: "12px" }}>{movError}</p>}
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => setShowMovModal(false)} disabled={movSaving}
                style={{ flex: 1, padding: "12px", fontSize: "13px", fontWeight: "600", backgroundColor: "white", color: "#737373", border: "1px solid #E8E8E8", borderRadius: "8px", cursor: "pointer" }}>Cancelar</button>
              <button onClick={saveMovement} disabled={movSaving}
                style={{ flex: 2, padding: "12px", fontSize: "13px", fontWeight: "700", backgroundColor: "#0A0A0A", color: "white", border: "none", borderRadius: "8px", cursor: "pointer", opacity: movSaving ? 0.6 : 1 }}>
                {movSaving ? "Guardando…" : "Registrar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AVISO ANTES DE COBRAR: la caja abierta es de otro dia */}
      {avisoCajaVieja && cashSession && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: "16px" }}>
          <div style={{ backgroundColor: "white", borderRadius: "12px", padding: "24px", width: "100%", maxWidth: "400px" }}>
            <h2 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "8px" }}>La caja es de otro día</h2>
            <p style={{ fontSize: "14px", color: "#525252", marginBottom: "20px", lineHeight: 1.5 }}>
              Está abierta desde el {diaAR(cashSession.openedAt)}. Si cobrás ahora, esta venta se suma a ese cierre. Si la cerrás, lo que tenés en el carrito no se pierde.
            </p>
            <button onClick={() => { setAvisoCajaVieja(false); openCloseModal(); }}
              style={{ width: "100%", padding: "14px", fontSize: "14px", fontWeight: "700", backgroundColor: "#0A0A0A", color: "white", border: "none", borderRadius: "8px", cursor: "pointer", marginBottom: "8px" }}>
              Cerrar esa caja
            </button>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => setAvisoCajaVieja(false)} style={{ flex: 1, padding: "12px", fontSize: "13px", fontWeight: "600", borderRadius: "8px", cursor: "pointer", backgroundColor: "white", color: "#737373", border: "1px solid #E8E8E8" }}>Volver</button>
              <button onClick={() => { setAvisoCajaVieja(false); openPaymentModal(true); }} style={{ flex: 1, padding: "12px", fontSize: "13px", fontWeight: "600", borderRadius: "8px", cursor: "pointer", backgroundColor: "white", color: "#0A0A0A", border: "1px solid #0A0A0A" }}>Cobrar igual</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CIERRE DE CAJA (components/pos/CierreCaja.tsx) */}
      {showCloseModal && cashSession && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: "16px" }}>
          <div style={{ backgroundColor: "white", borderRadius: "12px", padding: "24px", width: "100%", maxWidth: "420px", maxHeight: "calc(100dvh - 32px)", overflowY: "auto" }}>
            <CierreCaja sessionId={cashSession.id} onCancel={() => setShowCloseModal(false)} onDone={finishClosing} />
          </div>
        </div>
      )}

      {/* MODAL DE VENTAS DEL TURNO */}
      {showSalesModal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: "16px" }}>
          <div style={{ backgroundColor: "white", borderRadius: "12px", padding: "24px", width: "100%", maxWidth: "440px", maxHeight: "80vh", display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: "700" }}>Ventas del turno</h2>
              <button onClick={() => setShowSalesModal(false)} style={{ background: "none", border: "none", color: "#737373", cursor: "pointer", fontSize: "18px" }}>×</button>
            </div>

            <div style={{ overflowY: "auto", flex: 1 }}>
              {loadingSales ? (
                <p style={{ fontSize: "13px", color: "#737373" }}>Cargando...</p>
              ) : salesList && salesList.length > 0 ? (
                salesList.map((s, i) => {
                  const voided = s.status === "CANCELLED";
                  // Separador por dia con su total (la lista viene de la mas nueva a la mas vieja)
                  const dia = diaAR(s.createdAt);
                  const primeraDelDia = i === 0 || diaAR(salesList[i - 1].createdAt) !== dia;
                  return (
                    <div key={s.id}>
                    {primeraDelDia && (
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: "700", padding: i === 0 ? "0 0 6px" : "18px 0 6px", borderBottom: "1px solid #E8E8E8" }}>
                        <span>{esDeOtroDia(s.createdAt) ? dia : "Hoy"}</span>
                        <span>${salesList.filter((x) => x.status !== "CANCELLED" && diaAR(x.createdAt) === dia).reduce((sum, x) => sum + x.total, 0).toLocaleString("es-AR")}</span>
                      </div>
                    )}
                    <VentaFila
                      id={s.id}
                      orderNumber={s.orderNumber}
                      customer={s.customer || ""}
                      items={s.items || []}
                      detalle={new Date(s.createdAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" }) + " · " + (s.paymentLabel || PAYMENT_LABELS[(s.paymentMethod as PaymentMethod) || "EFECTIVO"] || s.paymentMethod) + (s.sellerName ? " · vendió " + s.sellerName.split(" ")[0] : "")}
                      total={s.total}
                      voided={voided}
                      nota={s.notes}
                    />
                    </div>
                  );
                })
              ) : (
                <p style={{ fontSize: "13px", color: "#A3A3A3", textAlign: "center", marginTop: "20px" }}>Todavia no hay ventas en este turno</p>
              )}
            </div>

            {salesList && salesList.length > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "16px", paddingTop: "16px", borderTop: "1px solid #E8E8E8" }}>
                <span style={{ fontSize: "13px", fontWeight: "600" }}>Total del turno</span>
                <span style={{ fontSize: "16px", fontWeight: "700" }}>
                  ${salesList.filter((s) => s.status !== "CANCELLED").reduce((sum, s) => sum + s.total, 0).toLocaleString("es-AR")}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      <style>{`
        .pos-short { display: none; }
        .pos-mode-seg { display: none; }
        .pos-mobile-bar { display: none; }
        @media (max-width: 768px) {
          .pos-container { flex-direction: column; height: auto !important; min-height: 100vh; padding-bottom: calc(84px + env(safe-area-inset-bottom)); }
          .pos-scan-panel { padding: 16px !important; overflow: visible !important; }
          .pos-cart-panel { width: 100% !important; border-left: none !important; border-top: 1px solid #E8E8E8; }
          .pos-cart-lector { display: none !important; }
          .pos-desktop-only { display: none !important; }
          /* Botones de arriba: 3 iguales, en un renglon */
          .pos-actions { display: grid !important; grid-template-columns: repeat(3, 1fr); width: 100%; }
          .pos-actions button { padding: 10px 6px !important; white-space: nowrap; }
          .pos-long { display: none; }
          .pos-short { display: inline; }
          /* Selector de modo */
          .pos-mode-seg { display: flex; background: #E8E8E8; border-radius: 12px; padding: 4px; gap: 4px; margin-bottom: 12px; }
          .pos-mode-seg button { flex: 1; padding: 10px 6px; border: none; border-radius: 9px; background: transparent; font-size: 13px; font-weight: 600; color: #525252; cursor: pointer; }
          .pos-mode-seg button.on { background: white; color: #0A0A0A; box-shadow: 0 1px 3px rgba(0,0,0,.12); }
          /* Camara: boton y visor grandes */
          .pos-scan-btn { padding: 28px !important; font-size: 22px !important; border-radius: 16px !important; }
          .pos-qr { max-width: none !important; border-radius: 16px !important; }
          .pos-stop-btn { width: 100%; padding: 14px !important; }
          /* Barra fija abajo */
          .pos-mobile-bar { display: flex; align-items: center; gap: 12px; position: fixed; left: 0; right: 0; bottom: 0; z-index: 50; background: rgba(255,255,255,.97); border-top: 1px solid #E8E8E8; padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); box-shadow: 0 -4px 16px rgba(0,0,0,.06); }
        }
        @keyframes scanFlash {
          0% { background-color: #DCFCE7; box-shadow: 0 0 0 2px #16A34A; }
          100% { background-color: white; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
        }
        .scan-flash { animation: scanFlash 0.6s ease-out; }
      `}</style>
    </div>
  );
}
