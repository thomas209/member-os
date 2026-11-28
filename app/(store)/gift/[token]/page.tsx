import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import GiftExperience from "./GiftExperience";

export const dynamic = "force-dynamic";
// Vista previa del link (Instagram/WhatsApp): imagen propia de la gift card con el logo real.
export const metadata: Metadata = {
  title: "Tu gift card de 30% OFF · Member Club",
  description: "Abrila, completá tus datos y recibí tu código para tu primera compra online.",
  robots: { index: false, follow: false },
  openGraph: {
    title: "Tu gift card de 30% OFF · Member Club",
    description: "Abrila, completá tus datos y recibí tu código para tu primera compra online.",
    images: [{ url: "/og-gift.jpg", width: 1200, height: 630, alt: "Member Club · Gift card 30% OFF" }],
    type: "website",
  },
  twitter: { card: "summary_large_image", images: ["/og-gift.jpg"] },
};

export default async function GiftPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Link de demo para mostrar como se ve (no toca la base)
  if (token === "demo") {
    return (
      <div style={{ maxWidth: 520, margin: "0 auto", padding: "36px 24px 64px", overflow: "hidden" }}>
        <GiftExperience demo token="demo" percent={30} minAmount={100000} days={30} username="member_ba" claimed={null} />
      </div>
    );
  }
  const reply = await prisma.commentReply.findUnique({ where: { token }, include: { rule: true } });
  if (!reply || !reply.rule.giftPercent) {
    return (
      <div style={{ maxWidth: 520, margin: "0 auto", padding: "64px 24px", textAlign: "center" }}>
        <h1 className="co-titulo" style={{ fontSize: 26 }}>Este link no es válido</h1>
        <p style={{ color: "#6E6E73" }}>Puede que ya haya vencido. Escribinos por Instagram a @member_ba.</p>
      </div>
    );
  }
  let claimed = null;
  if (reply.claimedAt && reply.couponCode) {
    const c = await prisma.coupon.findUnique({ where: { code: reply.couponCode }, select: { validUntil: true } });
    claimed = { code: reply.couponCode, email: reply.email || "", validUntil: c?.validUntil ? c.validUntil.toISOString() : null };
  }
  return (
    <div style={{ maxWidth: 520, margin: "0 auto", padding: "36px 24px 64px", overflow: "hidden" }}>
      <GiftExperience
        token={token}
        percent={reply.rule.giftPercent}
        minAmount={reply.rule.giftMinAmount}
        days={reply.rule.giftDays || 30}
        username={reply.igUsername}
        claimed={claimed}
      />
    </div>
  );
}
