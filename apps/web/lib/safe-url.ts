/** Returns the URL only if it is a same-origin path (not protocol-relative) or https:. */
export function safeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const u = url.trim();
  // Inline organisation logos (raster only: SVG can carry script).
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u) && u.length <= 400_000)
    return u;
  if (u.startsWith("/") && !u.startsWith("//") && !u.startsWith("/\\")) return u;
  try {
    return new URL(u).protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

const EMBED_HOSTS = new Set([
  "www.youtube.com",
  "www.youtube-nocookie.com",
  "youtube.com",
  "player.vimeo.com",
]);

/** Returns the URL only if it is an https URL on an allow-listed video embed host. */
export function safeEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "https:" && EMBED_HOSTS.has(parsed.hostname)) return parsed.toString();
  } catch {
    /* invalid URL */
  }
  return null;
}

/** Notification links must be same-origin absolute paths. */
export function safeInternalLink(link: unknown): string | null {
  return typeof link === "string" && /^\/(?!\/)[^\s]*$/.test(link) ? link : null;
}
