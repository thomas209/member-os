import { NextResponse, NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { refrescarTienda } from "@/lib/storeCache";
import { upsertCustomerByEmail } from "@/lib/customerCrm";
import { sendLocalSaleEmail } from "@/lib/email";
import { getOrCreateLocalWebCoupon, LOCAL_WEB_COUPON } from "@/lib/localWebCoupon";
import { sendPosReceiptWhatsApp } from "@/lib/social/whatsappOrder";
import { POS_METHODS, readSplit, paymentLabel, type PaymentSplit, CARD_TYPES, type CardType } from "@/lib/payment-split";

// MIXTO = pago dividido (parte efectivo, parte tarjeta y/o transferencia)
const PAYMENT_METHODS = ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "MIXTO"];

class StockError extends Error {
  detail: { productName: string; size: string; available: number };
  constructor(detail: { productName: string; size: string; available: number }) {
    super("Stock insuficiente");
    this.detail = detail;
  }
}

class CheckoutError extends Error {}

// Cobra el carrito del POS: crea la orden, descuenta stock de forma
// atomica (evita vender de mas si dos cajas tocan la misma variante
// al mismo tiempo) y registra el movimiento de stock. Acepta un cupon
// (couponCode) y/o un descuento manual en pesos (manualDiscount).
export async function POST(request: NextRequest) {
  let idemKey: string | null = null;
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const body = await request.json();
    const { items, paymentMethod, couponCode } = body;

    // Anti cobro doble: el POS manda un codigo unico por cobro. Si la misma venta
    // llega dos veces (doble toque, wifi que se corta y reintenta), se devuelve la
    // venta ya hecha en vez de crear otra. Se guarda en paymentId, que es unico
    // y no se usa en las ventas del local.
    idemKey = typeof body.idempotencyKey === "string" && /^[A-Za-z0-9-]{8,100}$/.test(body.idempotencyKey)
      ? "pos:" + body.idempotencyKey
      : null;
    if (idemKey) {
      const previa = await prisma.order.findUnique({ where: { paymentId: idemKey } });
      if (previa) {
        return NextResponse.json({ orderId: previa.id, orderNumber: previa.orderNumber, total: Number(previa.total), duplicate: true });
      }
    }
    // Nota interna de la venta (no sale en el comprobante del cliente)
    const notes = String(body.notes || "").trim().slice(0, 500) || null;
    const manualDiscountInput = Math.max(0, Number(body.manualDiscount) || 0);

    // Datos del cliente son opcionales en el POS (se guardan igual que en el checkout online)
    const customerName = String(body.customerName || "").trim();
    const customerEmail = String(body.customerEmail || "").trim();
    const customerPhone = String(body.customerPhone || "").trim();
    const nameParts = customerName.split(/\s+/).filter(Boolean);
    const guestFirstName = nameParts[0] || null;
    const guestLastName = nameParts.slice(1).join(" ") || null;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "El carrito esta vacio" }, { status: 400 });
    }
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      return NextResponse.json({ error: "Metodo de pago invalido" }, { status: 400 });
    }
    // Pago dividido: tiene que haber al menos dos medios con monto. Que la
    // suma de exacto el total se revisa abajo, cuando ya se calculo el total.
    const splitInput: PaymentSplit = paymentMethod === "MIXTO" ? readSplit(body.paymentSplit) : {};
    // Dolares billete: el valor en pesos se calcula aca con la cotizacion del cobro
    delete splitInput.DOLARES;
    const usd = paymentMethod === "MIXTO" ? Math.round((Number(body.usd) || 0) * 100) / 100 : 0;
    const cotizacion = Number(body.cotizacion) || 0;
    if (usd > 0) {
      if (!(cotizacion > 0)) return NextResponse.json({ error: "Poné a cuánto tomás el dólar" }, { status: 400 });
      splitInput.DOLARES = Math.round(usd * cotizacion);
    }
    // Con tarjeta (sola o en un pago dividido) hay que decir si fue debito o credito
    const usaTarjeta = paymentMethod === "TARJETA" || (paymentMethod === "MIXTO" && (splitInput.TARJETA || 0) > 0);
    const cardType = (CARD_TYPES as readonly string[]).includes(body.cardType) ? (body.cardType as CardType) : null;
    if (usaTarjeta && !cardType) {
      return NextResponse.json({ error: "Elegí si la tarjeta fue débito, crédito 1 pago o crédito 3 cuotas" }, { status: 400 });
    }
    if (paymentMethod === "MIXTO" && !(usd > 0) && Object.keys(splitInput).length < 2) {
      return NextResponse.json({ error: "Para dividir el pago carga el monto de al menos dos medios" }, { status: 400 });
    }

    const cashSession = await prisma.cashRegisterSession.findFirst({ where: { status: "OPEN" }, orderBy: { openedAt: "desc" } });
    if (!cashSession) {
      return NextResponse.json({ error: "No hay una caja abierta. Abri la caja antes de cobrar." }, { status: 400 });
    }

    const createdBy = "pos:" + String(token.email || token.id);

    // Si se cargo email del cliente, la venta queda vinculada a su
    // registro de cliente igual que las compras online (no hace falta
    // que tenga cuenta). Si no se cargo email, la venta sigue quedando
    // como venta anonima, sin romper nada del flujo actual.
    // Si lo eligieron del buscador, se usa esa ficha y no se crea otra
    // (solo se le completa el telefono si no tenia).
    const elegido = body.customerId ? await prisma.customer.findUnique({ where: { id: String(body.customerId) }, select: { id: true, phone: true } }) : null;
    if (elegido && !elegido.phone && customerPhone) {
      await prisma.customer.update({ where: { id: elegido.id }, data: { phone: customerPhone } });
    }
    const customerId = elegido
      ? elegido.id
      : customerEmail
      ? await upsertCustomerByEmail({
          email: customerEmail,
          firstName: guestFirstName,
          lastName: guestLastName,
          phone: customerPhone,
        })
      : null;

    const order = await prisma.$transaction(async (tx) => {
      let subtotal = 0;
      const orderItemsData: any[] = [];
      const movementsData: { variantId: string; quantity: number; previousStock: number; newStock: number }[] = [];

      for (const raw of items) {
        const qty = Number(raw.qty);
        if (!raw.variantId || !qty || qty < 1) {
          throw new StockError({ productName: "Item invalido", size: "-", available: 0 });
        }

        const variant = await tx.productVariant.findUnique({
          where: { id: raw.variantId },
          include: { product: { include: { brand: true } } },
        });

        // Los ocultos de la web ("solo local") se venden igual en el local; los archivados no.
        if (!variant || variant.product.deletedAt) {
          throw new StockError({ productName: "Producto no encontrado", size: "-", available: 0 });
        }
        if (!(Number(variant.product.price) > 0)) {
          throw new CheckoutError(variant.product.name + " no tiene precio. Ponéselo en Productos antes de venderlo.");
        }

        // Update atomico con guarda de stock: solo descuenta si en este
        // instante hay stock suficiente. Si otra venta ya lo agoto, count === 0.
        const updateResult = await tx.productVariant.updateMany({
          where: { id: variant.id, stock: { gte: qty } },
          data: { stock: { decrement: qty } },
        });

        if (updateResult.count === 0) {
          throw new StockError({
            productName: variant.product.name,
            size: variant.size,
            available: variant.stock,
          });
        }

        const price = Number(variant.product.price);
        subtotal += price * qty;

        orderItemsData.push({
          variantId: variant.id,
          productId: variant.product.id,
          productName: variant.product.name,
          productBrand: variant.product.brand.name,
          size: variant.size,
          unitPrice: price,
          quantity: qty,
          isEncargo: variant.product.isEncargo,
        });

        movementsData.push({
          variantId: variant.id,
          quantity: qty,
          previousStock: variant.stock,
          newStock: variant.stock - qty,
        });
      }

      // Cupon (opcional): misma validacion que el checkout online
      let coupon = null;
      let couponDiscount = 0;
      if (couponCode && String(couponCode).trim()) {
        coupon = await tx.coupon.findUnique({ where: { code: String(couponCode).trim().toUpperCase() } });
        if (!coupon || !coupon.isActive) throw new CheckoutError("Cupon invalido");
        if (coupon.validUntil && coupon.validUntil < new Date()) throw new CheckoutError("Cupon expirado");
        if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) throw new CheckoutError("Cupon sin usos disponibles");
        if (coupon.minOrderAmount && subtotal < Number(coupon.minOrderAmount)) {
          throw new CheckoutError("Monto minimo no alcanzado para el cupon");
        }
        couponDiscount = coupon.type === "PERCENTAGE" ? subtotal * (Number(coupon.value) / 100) : Number(coupon.value);
      }

      // El descuento manual se suma al del cupon, pero nunca puede superar el subtotal
      const discountAmount = Math.min(subtotal, couponDiscount + manualDiscountInput);
      const total = subtotal - discountAmount;

      // Pago dividido: la suma tiene que dar el total (se tolera $1 por
      // redondeo y esa diferencia se ajusta en el medio de mayor monto).
      let paymentSplit: PaymentSplit | undefined;
      let vuelto = 0;
      if (paymentMethod === "MIXTO") {
        const sum = POS_METHODS.reduce((acc, m) => acc + (splitInput[m] || 0), 0);
        // Dolares de mas: se da vuelto en pesos. Solo si no hay tarjeta ni transferencia
        // (ahi pasarse es un error de carga) y si el vuelto es menor a lo que valen los dolares.
        if (usd > 0 && sum - total > 1 && !splitInput.TARJETA && !splitInput.TRANSFERENCIA && sum - total < splitInput.DOLARES!) {
          vuelto = Math.round((sum - total) * 100) / 100;
        }
        if (Math.abs(sum - vuelto - total) > 1) {
          throw new CheckoutError(
            "Los montos del pago dividido suman $" + Math.round(sum).toLocaleString("es-AR") +
            " y el total es $" + Math.round(total).toLocaleString("es-AR") + ". Revisalos."
          );
        }
        paymentSplit = { ...splitInput };
        const biggest = POS_METHODS.filter((m) => paymentSplit![m]).sort((a, b) => paymentSplit![b]! - paymentSplit![a]!)[0];
        paymentSplit[biggest] = Math.round((paymentSplit[biggest]! + (total - (sum - vuelto))) * 100) / 100;
      }

      const createdOrder = await tx.order.create({
        data: {
          status: "PAID",
          subtotal,
          discountAmount,
          shippingCost: 0,
          total,
          channel: "POS",
          paymentMethod,
          // Montos del pago dividido + tipo de tarjeta (clave "tarjeta")
          // y dolares ("usd", "cotizacion", "vuelto")
          paymentSplit: usaTarjeta || usd > 0
            ? { ...(paymentSplit || {}), ...(usaTarjeta ? { tarjeta: cardType } : {}), ...(usd > 0 ? { usd, cotizacion, ...(vuelto ? { vuelto } : {}) } : {}) }
            : paymentSplit,
          notes,
          paymentId: idemKey ?? undefined,
          sellerName: token.name ? String(token.name) : null,
          cashRegisterSessionId: cashSession.id,
          couponId: coupon?.id,
          couponCode: coupon?.code,
          customerId: customerId || undefined,
          guestFirstName,
          guestLastName,
          guestEmail: customerEmail || null,
          guestPhone: customerPhone || null,
          items: { create: orderItemsData },
        },
      });

      if (coupon) {
        await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
      }

      for (const m of movementsData) {
        await tx.stockMovement.create({
          data: {
            variantId: m.variantId,
            type: "PURCHASE",
            quantity: -m.quantity,
            previousStock: m.previousStock,
            newStock: m.newStock,
            orderId: createdOrder.id,
            createdBy,
          },
        });
      }

      return createdOrder;
    });

    // Si el cliente cargo su mail en el POS, le mandamos el mismo mail de
    // confirmacion que recibe una compra online (con el link publico al
    // comprobante). Va en un try/catch aparte para que si Resend falla
    // (o no esta configurado) la venta ya cobrada no se vea afectada.
    let mailSent = false;
    let whatsappSent = false;
    if (customerEmail) {
      try {
        const orderWithItems = await prisma.order.findUnique({
          where: { id: order.id },
          include: {
            items: {
              include: {
                product: { include: { images: { orderBy: { isPrimary: "desc" }, take: 1 } } },
              },
            },
          },
        });

        if (orderWithItems) {
          const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";
          // Cupon personal para que la proxima compra la haga en la web. Si falla, el mail sale igual sin cupon.
          const cupon = await getOrCreateLocalWebCoupon(customerEmail).catch((e) => {
            console.error("No se pudo crear el cupon web para cliente del local:", e);
            return null;
          });
          // Mail propio de venta en el local (no el de la web: nada de envio ni "lo estamos preparando").
          await sendLocalSaleEmail({
            to: customerEmail,
            firstName: guestFirstName || "",
            orderNumber: orderWithItems.orderNumber,
            items: orderWithItems.items.map((item) => ({
              productName: item.productName,
              productBrand: item.productBrand,
              size: item.size,
              quantity: item.quantity,
              unitPrice: Number(item.unitPrice),
              image: item.product.images[0]?.url ?? null,
              isEncargo: item.isEncargo,
            })),
            subtotal: Number(orderWithItems.subtotal),
            discountAmount: Number(orderWithItems.discountAmount),
            total: Number(orderWithItems.total),
            pago: paymentLabel(orderWithItems.paymentMethod || "EFECTIVO", orderWithItems.paymentSplit),
            receiptUrl: baseUrl + "/receipt/" + orderWithItems.id,
            cupon: cupon
              ? {
                  code: cupon.code,
                  percent: LOCAL_WEB_COUPON.percent,
                  vence: cupon.validUntil.toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" }),
                  tiendaUrl: baseUrl + "/catalog?utm_source=local&utm_medium=email&utm_campaign=cupon-web",
                }
              : undefined,
          });
          mailSent = true;
        }
      } catch (emailError) {
        console.error("Error enviando mail de confirmacion de venta POS:", emailError);
      }
    }

    // WhatsApp automatico con el comprobante (si hay telefono y la plantilla esta configurada).
    // Si falla, la venta ya esta hecha: en el POS queda el boton para mandarlo a mano.
    if (customerPhone) {
      try {
        const r = await sendPosReceiptWhatsApp({ id: order.id, orderNumber: order.orderNumber, guestFirstName, guestPhone: customerPhone });
        whatsappSent = r.sent;
      } catch (waError) {
        console.error("Error enviando WhatsApp del comprobante POS:", waError);
      }
    }

    refrescarTienda();
    return NextResponse.json({
      orderId: order.id,
      orderNumber: order.orderNumber,
      total: Number(order.total),
      mailSent,
      whatsappSent,
    });
  } catch (error: any) {
    if (error instanceof StockError) {
      return NextResponse.json({ error: "Stock insuficiente", detail: error.detail }, { status: 409 });
    }
    if (error instanceof CheckoutError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    // Dos pedidos iguales al mismo tiempo: el segundo choca con el codigo unico.
    if (error?.code === "P2002" && idemKey) {
      try {
        const previa = await prisma.order.findUnique({ where: { paymentId: idemKey } });
        if (previa) return NextResponse.json({ orderId: previa.id, orderNumber: previa.orderNumber, total: Number(previa.total), duplicate: true });
      } catch {}
    }
    console.error("Error en checkout POS:", error);
    return NextResponse.json({ error: "Error al procesar el cobro" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
