import { env } from "../config/env";

/** Public base URL of a tenant: {slug}.BASE_DOMAIN in subdomain mode, otherwise the single web origin. */
export function orgBaseUrl(slug: string): string {
  if (!env.BASE_DOMAIN) return env.WEB_ORIGIN;
  const proto = new URL(env.WEB_ORIGIN).protocol;
  return `${proto}//${slug}.${env.BASE_DOMAIN}`;
}

/** True for https://{label}.BASE_DOMAIN (one DNS label only, so a.b.BASE_DOMAIN is rejected). */
export function isTenantOrigin(origin: string): boolean {
  if (!env.BASE_DOMAIN) return false;
  try {
    const u = new URL(origin);
    const suffix = `.${env.BASE_DOMAIN}`;
    if (u.protocol !== "https:" || !u.hostname.endsWith(suffix)) return false;
    return /^[a-z0-9-]{1,60}$/.test(u.hostname.slice(0, -suffix.length));
  } catch {
    return false;
  }
}
