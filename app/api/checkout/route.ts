import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { preference } from "@/lib/mercadopago";
import { calculateShippingCost } from "@/lib/shipping";
import { calculateTransferDiscount, BANK_CBU, BANK_HOLDER } from "@/lib/bankDetails";
import { sendTransferInstructionsEmail, datosEntrega } from "@/lib/email";
import { getCurrentCustomerId } from "@/lib/customerAuth";
import { upsertCustomerByEmail } from "@/lib/customerCrm";
import { checkCoupon } from "@/lib/coupons";
import { pickupsFor, PICKUP_POINTS, type PickupId } from "@/lib/pickup";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { items, couponCode } = body;
    let shippingAddress = body.shippingAddress;
    // Entrega: "ENVIO" (a domicilio) o un punto de retiro ("PINAMAR" | "CABA")
    const retiro: PickupId | null = body.delivery === "PINAMAR" || body.delivery === "CABA" ? body.delivery : null;
    const paymentMethod = body.paymentMethod === "TRANSFERENCIA" ? "TRANSFERENCIA" : "MERCADOPAGO";
    const str = (v: unknown, max = 300) => (typeof v === "string" && v ? v.slice(0, max) : undefined);
    const metaInfo = {
      fbp: str(body.meta?.fbp),
      fbc: str(body.meta?.fbc),
      ip: str(request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(), 64),
      ua: str(request.headers.get("user-agent")),
    };

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "El carrito esta vacio" }, { status: 400 });
    }
    // No se confia en lo que manda el navegador: cantidades enteras y razonables
    // (antes una cantidad negativa bajaba el total).
    if (items.length > 50 || items.some((i: any) => !i?.variantId || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 20)) {
      return NextResponse.json({ error: "Carrito invalido" }, { status: 400 });
    }

    // Validar stock y obtener productos
    const orderItems = [];
    const pickupLocations: string[] = [];
    let subtotal = 0;

    for (const item of items) {
      const variant = await prisma.productVariant.findUnique({
        where: { id: item.variantId },
        include: { product: { include: { brand: true } } },
      });

      // Solo productos publicados, no archivados y con precio (los "solo local" no se venden online).
      if (!variant || !variant.product.isActive || variant.product.deletedAt || !(Number(variant.product.price) > 0)) {
        return NextResponse.json({ error: "Uno de los productos ya no esta disponible" }, { status: 400 });
      }

      if (variant.stock < item.quantity) {
        return NextResponse.json({
          error: "Stock insuficiente",
          detail: { productName: variant.product.name, size: variant.size }
        }, { status: 400 });
      }

      pickupLocations.push(variant.product.pickupLocation);
      const price = Number(variant.product.price);
      subtotal += price * item.quantity;

      orderItems.push({
        variantId: variant.id,
        productId: variant.product.id,
        productName: variant.product.name,
        productBrand: variant.product.brand.name,
        size: variant.size,
        unitPrice: price,
        quantity: item.quantity,
        isEncargo: variant.product.isEncargo,
      });
    }

    // Cupon: los comunes no se combinan con transferencia; los "solo
    // transferencia" (gift card) reemplazan el descuento por transferencia.
    let discountAmount = 0;
    let coupon = null;

    if (couponCode) {
      const r = await checkCoupon({ code: couponCode, subtotal, paymentMethod, email: shippingAddress?.email });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      coupon = r.coupon;
      discountAmount = r.discountAmount;
    } else if (paymentMethod === "TRANSFERENCIA") {
      discountAmount = calculateTransferDiscount(
        orderItems.map((i) => ({ price: i.unitPrice, quantity: i.quantity }))
      );
    }

    // Retiro: tiene que servir para todos los productos; sin costo de envio
    // y sin direccion (se guarda el punto de retiro en su lugar).
    if (retiro) {
      if (!pickupsFor(pickupLocations).includes(retiro)) {
        return NextResponse.json({ error: "Ese punto de retiro no está disponible para todos los productos del carrito" }, { status: 400 });
      }
      const a = (shippingAddress || {}) as Record<string, unknown>;
      shippingAddress = {
        firstName: a.firstName, lastName: a.lastName, email: a.email, phone: a.phone, whatsappOptIn: a.whatsappOptIn,
        retiro: PICKUP_POINTS[retiro].label,
        retiroDireccion: PICKUP_POINTS[retiro].address,
      };
    }

    const shippingCost = retiro ? 0 : calculateShippingCost(subtotal);
    const total = subtotal - discountAmount + shippingCost;

    // Si hay sesion de cliente, la orden queda vinculada a la cuenta y
    // se actualiza su direccion guardada (la ultima usada). Si compra como
    // invitado pero dejo un email, igual se crea/actualiza su registro de
    // cliente por email (sin loguearlo) para que quede un solo historial
    // por persona en el panel de Clientes. El checkout de invitado sigue
    // funcionando exactamente igual, esto es invisible para el comprador.
    let customerId = await getCurrentCustomerId();
    if (customerId) {
      try {
        await prisma.customer.update({
          where: { id: customerId },
          data: {
            firstName: shippingAddress.firstName || undefined,
            lastName: shippingAddress.lastName || undefined,
            phone: shippingAddress.phone || undefined,
            defaultAddress: retiro ? undefined : shippingAddress,
          },
        });
      } catch (err) {
        console.error("No se pudo actualizar los datos del cliente:", err);
      }
    } else if (shippingAddress.email) {
      customerId = await upsertCustomerByEmail({
        email: shippingAddress.email,
        firstName: shippingAddress.firstName,
        lastName: shippingAddress.lastName,
        phone: shippingAddress.phone,
        defaultAddress: retiro ? undefined : shippingAddress,
      });
    }

    // Crear orden en DB
    const order = await prisma.order.create({
      data: {
        customerId: customerId || undefined,
        guestEmail: shippingAddress.email,
        guestFirstName: shippingAddress.firstName,
        guestLastName: shippingAddress.lastName,
        guestPhone: shippingAddress.phone,
        status: "PENDING",
        paymentMethod,
        subtotal,
        discountAmount,
        shippingCost,
        total,
        couponId: coupon?.id,
        couponCode: coupon ? coupon.code : null,
        shippingMethod: retiro ? PICKUP_POINTS[retiro].label : null,
        // _meta: datos tecnicos para atribuir la compra en Meta (Conversions API).
        // Solo queda en el pedido, no en la ficha del cliente.
        shippingAddress: { ...shippingAddress, _meta: metaInfo },
        items: {
          create: orderItems,
        },
      },
    });

    const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";

    // Transferencia bancaria directa: no pasa por Mercado Pago, no hay
    // confirmacion automatica. Se manda a una pantalla con los datos
    // bancarios y el pedido queda PENDING hasta que se confirme a mano
    // desde el admin.
    if (paymentMethod === "TRANSFERENCIA") {
      const transferUrl = baseUrl + "/checkout/transfer/" + order.id;

      // Este es el primer mail del pedido ("gracias por tu compra", estado
      // esperando el pago): sale solo, sin esperar la confirmacion manual.
      if (shippingAddress.email) {
        try {
          // Fotos de los productos para el mail. Si esta consulta falla, el
          // mail sale igual, sin fotos.
          const fotos = new Map<string, string | null>();
          try {
            const productos = await prisma.product.findMany({
              where: { id: { in: orderItems.map((i) => i.productId) } },
              select: { id: true, images: { orderBy: { isPrimary: "desc" }, take: 1 } },
            });
            for (const p of productos) fotos.set(p.id, p.images[0]?.url ?? null);
          } catch (fotoError) {
            console.error("No se pudieron cargar las fotos para el mail:", fotoError);
          }

          await sendTransferInstructionsEmail({
            to: shippingAddress.email,
            firstName: shippingAddress.firstName || "",
            orderNumber: order.orderNumber,
            total,
            cbu: BANK_CBU,
            holder: BANK_HOLDER,
            transferUrl,
            trackingPageUrl: baseUrl + "/seguimiento/" + order.id,
            envioA: datosEntrega(shippingAddress).envioA,
            items: orderItems.map((i) => ({
              productName: i.productName,
              productBrand: i.productBrand,
              size: i.size,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              image: fotos.get(i.productId) ?? null,
              isEncargo: i.isEncargo,
            })),
          });
        } catch (emailError) {
          console.error("No se pudo enviar el email de instrucciones de transferencia:", emailError);
        }
      }

      return NextResponse.json({
        orderId: order.id,
        orderNumber: order.orderNumber,
        redirectUrl: transferUrl,
      });
    }

    // Crear preferencia en MP
    const mpItems = orderItems.map((item) => ({
      id: item.variantId,
      title: item.productName + " - Talle " + item.size,
      quantity: item.quantity,
      unit_price: Number(item.unitPrice),
      currency_id: "ARS",
    }));

    if (shippingCost > 0) {
      mpItems.push({
        id: "shipping",
        title: "Envío",
        quantity: 1,
        unit_price: shippingCost,
        currency_id: "ARS",
      });
    }

    // La orden ya quedo creada en DB como PENDING antes de este punto. Si
    // Mercado Pago rechaza la preferencia (token vencido/invalido, item
    // invalido, etc.) esa orden queda huerfana pero visible en Pedidos —
    // por eso separamos este try/catch del resto: logueamos el motivo
    // puntual de MP en vez de perderlo en el catch generico de abajo.
    let mpPreference;
    try {
      mpPreference = await preference.create({
        body: {
          items: mpItems,
          payer: {
            email: shippingAddress.email,
            name: shippingAddress.firstName,
            surname: shippingAddress.lastName,
          },
          back_urls: {
            success: baseUrl + "/checkout/success?orderId=" + order.id,
            failure: baseUrl + "/checkout?error=payment_failed",
            pending: baseUrl + "/checkout/success?orderId=" + order.id,
          },
          external_reference: order.id,
          notification_url: baseUrl + "/api/webhooks/mercadopago",
        },
      });
    } catch (mpError: any) {
      console.error("Error creando preferencia de Mercado Pago para orden " + order.id + ":", {
        message: mpError?.message,
        status: mpError?.status,
        cause: mpError?.cause,
      });
      return NextResponse.json({
        error: "No pudimos conectar con Mercado Pago. Probá de nuevo en unos minutos o elegí pagar por transferencia.",
        orderId: order.id,
      }, { status: 502 });
    }

    return NextResponse.json({
      orderId: order.id,
      orderNumber: order.orderNumber,
      checkoutUrl: mpPreference.init_point,
    });
  } catch (error) {
    console.error("Checkout error:", error);
    return NextResponse.json({ error: "Error al procesar el checkout" }, { status: 500 });
  }
}
export const dynamic = "force-dynamic";
