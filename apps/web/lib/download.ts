const csrf = () => {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|;\s*)csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
};

/** Fetch a file from the API (same-origin, CSRF-protected for POST) and save it in the browser. */
export async function downloadFile(
  path: string,
  filename: string,
  init: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<boolean> {
  const method = init.method ?? "GET";
  const token = method === "POST" ? csrf() : null;
  const res = await fetch(`/api/v1${path}`, {
    method,
    credentials: "include",
    headers: {
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { "X-CSRF-Token": token } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) return false;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
