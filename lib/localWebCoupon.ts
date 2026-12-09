// Cupon personal para que el cliente del LOCAL haga su proxima compra en la WEB.
// Se genera al cobrar en el POS si se cargo el email, y va en el mail del comprobante.
// 10% OFF, un solo uso, solo para ese email, vence a los 60 dias, sin minimo.
// No se suma con el descuento por transferencia (regla comun de cupones en lib/coupons).
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

export const LOCAL_WEB_COUPON = { percent: 10, days: 60, source: "local-web" };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O/1/I

function newCode() {
  const b = crypto.randomBytes(6);
  return "WEB-" + Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join("");
}

// Si ya tiene uno vigente y sin usar, se reusa (no se acumulan cupones por cada visita al local).
export async function findLocalWebCoupon(email: string) {
  const e = email.trim().toLowerCase();
  if (!e) return null;
  const c = await prisma.coupon.findFirst({
    where: { source: LOCAL_WEB_COUPON.source, email: e, isActive: true, usedCount: 0, validUntil: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  return c ? { code: c.code, validUntil: c.validUntil! } : null;
}

export async function getOrCreateLocalWebCoupon(email: string) {
  const e = email.trim().toLowerCase();
  if (!e || !e.includes("@")) return null;
  const existente = await findLocalWebCoupon(e);
  if (existente) return existente;

  const validUntil = new Date(Date.now() + LOCAL_WEB_COUPON.days * 24 * 60 * 60 * 1000);
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    try {
      await prisma.coupon.create({
        data: {
          code, type: "PERCENTAGE", value: LOCAL_WEB_COUPON.percent,
          maxUses: 1, validUntil, source: LOCAL_WEB_COUPON.source, email: e,
        },
      });
      return { code, validUntil };
    } catch (err: any) {
      if (err?.code !== "P2002") throw err; // codigo repetido: probar otro
    }
  }
  return null;
}
