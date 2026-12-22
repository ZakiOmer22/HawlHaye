import { getItem, setItem, deleteItem } from "../lib/storage"; // Use cross-platform storage
import { API_URL, WEB_ORIGIN } from "../config";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const CSRF_KEY = "hawl.csrf";
let csrfToken: string | null = null;
let onSessionLost: (() => void) | null = null;
let onPasswordChangeRequired: (() => void) | null = null;

/**
 * Explicit cookie jar. The API authenticates with httpOnly cookies, but React Native's native cookie
 * stores are unreliable (plain-http dev servers, IP hosts, SameSite quirks), which showed up as
 * "signed in but the session cookie was not stored". So we read Set-Cookie ourselves, keep the values
 * in SecureStore and send them back in an explicit Cookie header (requests use credentials: "omit").
 */
const JAR_KEY = "hawl.cookies";
let jar: Record<string, string> = {};

function persistJar() {
  const keys = Object.keys(jar);
  if (keys.length) void setItem(JAR_KEY, JSON.stringify(jar));
  else void deleteItem(JAR_KEY);
}
export function clearCookies(): void {
  jar = {};
  persistJar();
}
function storeCookies(res: Response): void {
  const raw = res.headers.get("set-cookie");
  if (!raw) return;
  let changed = false;
  for (const part of raw.split(/,(?=\s*[A-Za-z0-9_.-]+=)/)) {
    const [pair, ...attrs] = part.split(";");
    if (!pair) continue;
    const eq = pair.indexOf("=");
    if (eq < 1) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    const expired =
      value === "" ||
      attrs.some((a) => {
        const exp = /^\s*expires=(.+)$/i.exec(a);
        if (exp?.[1]) return Date.parse(exp[1]) <= Date.now();
        return /^\s*max-age=0*\s*$/i.test(a);
      });
    if (expired) delete jar[name];
    else jar[name] = value;
    changed = true;
  }
  if (changed) persistJar();
}

export async function loadCsrf(): Promise<void> {
  csrfToken = await getItem(CSRF_KEY);
  try {
    jar = JSON.parse((await getItem(JAR_KEY)) ?? "{}") as Record<string, string>;
  } catch {
    jar = {};
  }
}
export async function setCsrf(token: string | null): Promise<void> {
  csrfToken = token;
  if (token) await setItem(CSRF_KEY, token);
  else {
    await deleteItem(CSRF_KEY);
    clearCookies();
  }
}
export function setSessionLostHandler(fn: (() => void) | null) {
  onSessionLost = fn;
}
export function setPasswordChangeHandler(fn: (() => void) | null) {
  onPasswordChangeRequired = fn;
}

/** Headers every request needs */
export function baseHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  // The API's CSRF layer rejects any mutation without an Origin equal to WEB_ORIGIN. Browsers add it
  // themselves; React Native does not, so always send it explicitly (native fetch allows this).
  headers["Origin"] = WEB_ORIGIN;
  const cookie = Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  if (cookie) headers["Cookie"] = cookie;

  return headers;
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const AUTH_FREE = new Set([
  "/access-requests",
  "/auth/login",
  "/auth/passkeys/login/options",
  "/auth/passkeys/login/verify",
  "/auth/2fa/authenticate",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/invite/accept",
]);
const SESSION_CODES = new Set(["unauthenticated", "session_idle", "csrf_failed"]);

interface Opts {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

type ErrBody = {
  message?: string;
  error?: string | { code?: string; message?: string };
  issues?: { path: (string | number)[]; message: string }[];
};

export async function request<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { ...baseHeaders(), ...opts.headers };

  let body: string | FormData | undefined;

  if (opts.form) {
    body = opts.form;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  } else if (MUTATING.has(method)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({});
  }

  // The API rotates the csrf cookie on some responses (2FA, impersonation...). The web reads the cookie
  // on every request, so do the same: the cookie jar is the source of truth, the login body token a fallback.
  const csrf = jar["csrf"] ?? csrfToken;
  if (MUTATING.has(method) && csrf) headers["X-CSRF-Token"] = csrf;

  // One retry on a dropped connection. Uploads are the usual victim: a hosting plan that was asleep, or an
  // idle keep-alive socket the server already closed, makes the first attempt fail before any byte is
  // answered. A timeout is NOT retried (the server may have received it).
  const attempts = opts.form || method === "GET" ? 2 : 1;
  let res: Response | undefined;
  let lastErr: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? (opts.form ? 60_000 : 20_000));
    try {
      res = await fetch(`${API_URL}/api/v1${path}`, {
        method,
        headers,
        body,
        credentials: "omit",
        signal: ctrl.signal,
      });
      break;
    } catch (e) {
      lastErr = e;
      if (e instanceof Error && e.name === "AbortError") break;
      if (attempt + 1 < attempts) await new Promise((r) => setTimeout(r, 1500));
    } finally {
      clearTimeout(timer);
    }
  }
  if (!res) {
    const aborted = lastErr instanceof Error && lastErr.name === "AbortError";
    throw new ApiError(
      0,
      aborted
        ? "Request timed out"
        : opts.form
          ? "The upload did not reach the server. Check your connection, then try again (or try a smaller file)."
          : "Network error. Check your connection.",
      "network",
    );
  }

  storeCookies(res);

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const j = (await res.json()) as ErrBody;
      if (j.error && typeof j.error === "object") {
        code = j.error.code;
        message = j.error.message ?? message;
      } else {
        if (typeof j.error === "string") code = j.error;
        if (j.message) message = j.message;
        if (j.issues?.length) message = j.issues.map((i) => i.message).join("\n");
      }
    } catch {
      // Ignore JSON parse errors, use default message
    }
    if (res.status === 429) code = "too_many_requests";

    if (code && SESSION_CODES.has(code) && !AUTH_FREE.has(path)) onSessionLost?.();
    if (code === "password_change_required") onPasswordChangeRequired?.();
    throw new ApiError(res.status, message, code);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function data<T>(path: string, opts?: Opts): Promise<T> {
  const r = await request<{ data: T }>(path, opts);
  return r.data;
}
