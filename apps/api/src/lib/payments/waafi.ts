import { randomUUID } from "node:crypto";
import { env } from "../../config/env";
import { HttpError } from "../../middleware/errors";

export type WaafiResult = { ok: boolean; reference?: string; code?: string; message?: string };

/** Somali mobile numbers: 252 + 9 digits (ZAAD 63/65/66/68, EVC 61/62...). */
export function normalizeSomaliMsisdn(input: string): string | null {
  const d = input.replace(/[^0-9]/g, "");
  const n = d.startsWith("252") ? d : d.startsWith("0") ? `252${d.slice(1)}` : `252${d}`;
  return /^252\d{9}$/.test(n) ? n : null;
}

/**
 * WaafiPay API_PURCHASE (ZAAD / EVC / eDahab wallets). The customer approves the charge
 * on their phone; the call returns once the wallet answers. Success = responseCode "2001".
 */
export async function waafiPurchase(args: {
  paymentId: string;
  phone: string;
  amountUsd: number;
  description: string;
}): Promise<WaafiResult> {
  if (!env.WAAFI_MERCHANT_UID || !env.WAAFI_API_USER_ID || !env.WAAFI_API_KEY) {
    throw new HttpError(503, "Mobile-money payments are not configured", "payments_unavailable");
  }
  const msisdn = normalizeSomaliMsisdn(args.phone);
  if (!msisdn) throw new HttpError(400, "Enter a valid Somali mobile number", "validation_error");
  const res = await fetch(env.WAAFI_BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      schemaVersion: "1.0",
      requestId: randomUUID(),
      timestamp: new Date().toISOString(),
      channelName: "WEB",
      serviceName: "API_PURCHASE",
      serviceParams: {
        merchantUid: env.WAAFI_MERCHANT_UID,
        apiUserId: env.WAAFI_API_USER_ID,
        apiKey: env.WAAFI_API_KEY,
        paymentMethod: "MWALLET_ACCOUNT",
        payerInfo: { accountNo: msisdn },
        transactionInfo: {
          referenceId: args.paymentId,
          invoiceId: args.paymentId,
          amount: args.amountUsd.toFixed(2),
          currency: "USD",
          description: args.description.slice(0, 100),
        },
      },
    }),
  }).catch(() => null);
  if (!res) return { ok: false, message: "Mobile-money provider unreachable" };
  const j = (await res.json().catch(() => ({}))) as {
    responseCode?: string;
    responseMsg?: string;
    params?: { state?: string; transactionId?: string; referenceId?: string };
  };
  const ok = j.responseCode === "2001" && j.params?.state === "APPROVED";
  return {
    ok,
    code: j.responseCode,
    message: j.responseMsg,
    reference: j.params?.transactionId ?? j.params?.referenceId,
  };
}
