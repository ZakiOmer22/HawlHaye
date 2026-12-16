import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyStripeSignature } from "./stripe";
import { normalizeSomaliMsisdn } from "./waafi";

describe("stripe signature", () => {
  const secret = "whsec_x";
  const body = '{"a":1}';
  const t = 1_700_000_000;
  const good = `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
  it("accepts a valid, fresh signature", () =>
    expect(verifyStripeSignature(body, good, secret, t * 1000)).toBe(true));
  it("rejects tampered body, wrong secret, stale timestamp, missing header", () => {
    expect(verifyStripeSignature('{"a":2}', good, secret, t * 1000)).toBe(false);
    expect(verifyStripeSignature(body, good, "other", t * 1000)).toBe(false);
    expect(verifyStripeSignature(body, good, secret, (t + 3600) * 1000)).toBe(false);
    expect(verifyStripeSignature(body, undefined, secret, t * 1000)).toBe(false);
  });
});

describe("waafi msisdn", () => {
  it("normalises Somali numbers", () => {
    expect(normalizeSomaliMsisdn("0634 123 456")).toBe("252634123456");
    expect(normalizeSomaliMsisdn("+252 63 4123456")).toBe("252634123456");
    expect(normalizeSomaliMsisdn("123")).toBeNull();
  });
});
