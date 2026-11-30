import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "../config/env";

const PREFIX = "enc:v1:";

function key(): Buffer {
  const ikm = env.TWOFA_ENCRYPTION_KEY ?? env.SESSION_SECRET;
  return Buffer.from(hkdfSync("sha256", ikm, "hawlhaye", "totp-secret-at-rest", 32));
}

/** AES-256-GCM. Output: enc:v1:<base64(iv|tag|ciphertext)>. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64");
}

/** Accepts legacy plaintext values (no prefix) so existing 2FA enrolments keep working. */
export function decryptSecret(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored;
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}
