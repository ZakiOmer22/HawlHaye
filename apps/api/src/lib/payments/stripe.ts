import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env";
import { HttpError } from "../../middleware/errors";

/** Stripe Checkout via the REST API (no SDK dependency). */
export async function createStripeCheckout(args: {
  paymentId: string;
  orgName: string;
  planLabel: string;
  amountCents: number;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
}): Promise<{ url: string; id: string }> {
  if (!env.STRIPE_SECRET_KEY)
    throw new HttpError(503, "Card payments are not configured", "payments_unavailable");
  const body = new URLSearchParams({
    mode: "payment",
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    client_reference_id: args.paymentId,
    "metadata[paymentId]": args.paymentId,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(args.amountCents),
    "line_items[0][price_data][product_data][name]": `HAWLHAYE ${args.planLabel} - ${args.orgName}`,
  });
  if (args.customerEmail) body.set("customer_email", args.customerEmail);
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as { id?: string; url?: string };
  if (!res.ok || !json.url || !json.id)
    throw new HttpError(502, "Card payment provider error", "payments_unavailable");
  return { url: json.url, id: json.id };
}

/** Verifies the Stripe-Signature header (HMAC-SHA256 of `${t}.${rawBody}`, 5 min tolerance). */
export function verifyStripeSignature(
  rawBody: Buffer | string,
  header: string | undefined,
  secret: string,
  now = Date.now(),
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => kv.split("=") as [string, string]),
  );
  const t = parts["t"];
  const sigs = header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3));
  if (!t || sigs.length === 0) return false;
  if (Math.abs(now / 1000 - Number(t)) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody.toString()}`).digest("hex");
  const eb = Buffer.from(expected);
  return sigs.some((s) => {
    const sb = Buffer.from(s);
    return sb.length === eb.length && timingSafeEqual(sb, eb);
  });
}
