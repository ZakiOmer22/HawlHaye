import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  // ── Core ────────────────────────────────────────────────────
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),

  // ── Existing ────────────────────────────────────────────────
  WEB_ORIGIN: z.string().url(),
  /** Passkey relying-party id (defaults to the WEB_ORIGIN host). Native apps must be associated with it. */
  PASSKEY_RP_ID: z.string().optional(),
  /** Comma-separated android:apk-key-hash:... origins of the signed Android app. */
  PASSKEY_ANDROID_ORIGINS: z.string().default(""),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(8),
  INVITE_TTL_HOURS: z.coerce.number().int().positive().default(48),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
  IDLE_TIMEOUT_MINUTES: z.coerce.number().int().positive().default(30),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  LEADERSHIP_2FA_GRACE_DAYS: z.coerce.number().int().min(0).default(7),

  // ── SMTP ────────────────────────────────────────────────────
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_SECURE: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),

  // ── SaaS: provider (eALIF) + billing ────────────────────────
  /** Shared secret used by the eALIF portal (X-Provider-Key). Unset = provider API disabled. */
  PROVIDER_API_KEY: z.string().min(32).optional(),
  /** Org that owns the platform. Its administrators are the super admins. */
  PROVIDER_ORG_ID: z.string().default("org_eallif"),
  /** e.g. hawlhaye.eallif.com: tenants live at {slug}.BASE_DOMAIN. Unset = single-domain mode. */
  BASE_DOMAIN: z.string().optional(),
  BILLING_GRACE_DAYS: z.coerce.number().int().min(0).default(7),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  WAAFI_BASE_URL: z.string().url().default("https://api.waafipay.net/asm"),
  WAAFI_MERCHANT_UID: z.string().optional(),
  WAAFI_API_USER_ID: z.string().optional(),
  WAAFI_API_KEY: z.string().optional(),

  // ── New: Network / headers ──────────────────────────────────
  ALLOWED_ORIGINS: z
    .string()
    .default("")
    .transform((s) =>
      s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  // ── New: Sessions ───────────────────────────────────────────
  SESSION_COOKIE_NAME: z.string().default("session"),

  // ── New: CSRF + audit chain ─────────────────────────────────
  CSRF_SECRET: z.string().min(32),
  AUDIT_CHAIN_SECRET: z.string().min(32),

  // ── Optional: key for encrypting TOTP secrets at rest (derived from SESSION_SECRET if unset)
  TWOFA_ENCRYPTION_KEY: z.string().min(32).optional(),
});

export type Env = z.infer<typeof schema>;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "db", "postgres"]);
const DEV_FALLBACK_KEYS = ["SESSION_SECRET", "CSRF_SECRET", "AUDIT_CHAIN_SECRET"] as const;

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return null;
  }
}

/**
 * The dev fallbacks below are PUBLIC values. Refuse to use them whenever the environment looks
 * like a real deployment (NODE_ENV forgotten on a server): a remote database or an https origin.
 */
function assertNoDevSecretsOnRealDeployment(source: NodeJS.ProcessEnv): void {
  if (source.NODE_ENV === "test") return;
  const dbHost = hostOf(source.DATABASE_URL);
  const webHost = hostOf(source.WEB_ORIGIN);
  const looksReal =
    (dbHost !== null && !LOCAL_HOSTS.has(dbHost)) ||
    (webHost !== null && !LOCAL_HOSTS.has(webHost) && source.WEB_ORIGIN?.startsWith("https://"));
  if (!looksReal) return;
  const missing = DEV_FALLBACK_KEYS.filter((k) => !source[k]);
  if (missing.length > 0 || !source.NODE_ENV) {
    throw new Error(
      "Refusing to start: this looks like a real deployment (remote DATABASE_URL / https " +
        "WEB_ORIGIN) but " +
        (!source.NODE_ENV ? "NODE_ENV is not set" : `${missing.join(", ")} not set`) +
        ". Set NODE_ENV=production and real secrets; public dev defaults are never used here.",
    );
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const isProd = source.NODE_ENV === "production";
  if (!isProd) assertNoDevSecretsOnRealDeployment(source);
  const withDefaults = isProd
    ? {
        // Production sits behind a reverse proxy (Caddy / Render / Vercel): trust one hop unless
        // told otherwise, otherwise every user shares the proxy's IP for rate limits and audit.
        TRUST_PROXY: "1",
        ...source,
      }
    : {
        // Dev-only fallbacks — real values from .env always win
        WEB_ORIGIN: "http://localhost:3000",
        DATABASE_URL: "postgresql://hawl:change-me@localhost:5432/hawl",
        SESSION_SECRET: "dev-only-secret-dev-only-secret-0000",
        // Deterministic dev-only secrets so the app boots without .env
        CSRF_SECRET: "dev-only-csrf-secret-dev-only-csrf-secret-0000",
        AUDIT_CHAIN_SECRET: "dev-only-audit-secret-dev-only-audit-secret-0000",
        IDLE_TIMEOUT_MINUTES: "30",
        PASSWORD_RESET_TTL_MINUTES: "60",
        ...source,
      };
  const parsed = schema.safeParse(withDefaults);
  if (!parsed.success) {
    console.error("Invalid environment:", parsed.error.flatten().fieldErrors);
    throw new Error("Invalid environment configuration");
  }
  return parsed.data;
}

export const env: Env = loadEnv();
