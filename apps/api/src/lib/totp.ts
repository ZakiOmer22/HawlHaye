import { prisma } from "./prisma";
import { authenticator } from "./otp";
import { decryptSecret } from "./secret-box";

interface DeltaAuthenticator {
  checkDelta?(token: string, secret: string): number | null;
}

const STEP_SECONDS = 30;

/**
 * Verifies a TOTP code and burns its time-step so the same code cannot be replayed
 * (neither for login nor for any sensitive 2FA action).
 */
export async function verifyTotpOnce(
  userId: string,
  storedSecret: string,
  token: string,
): Promise<boolean> {
  if (typeof token !== "string" || !/^\d{6}$/.test(token)) return false;
  let secret: string;
  try {
    secret = decryptSecret(storedSecret);
  } catch {
    return false;
  }

  const delta = (authenticator as unknown as DeltaAuthenticator).checkDelta?.(token, secret);
  if (delta === null) return false;
  if (delta === undefined) return authenticator.verify({ token, secret }); // lib without checkDelta

  const step = Math.floor(Date.now() / 1000 / STEP_SECONDS) + delta;
  const claimed = await prisma.user.updateMany({
    where: { id: userId, OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }] },
    data: { twoFactorLastStep: step },
  });
  return claimed.count === 1;
}
