"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/lib/api";
import { safeInternalLink } from "@/lib/safe-url";

export type NotificationPayload = {
  id?: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  createdAt?: string;
  readAt?: string | null;
};

type RealtimeContextValue = {
  notifications: NotificationPayload[];
  unreadCount: number;
  markAllRead: () => void;
  boardVersion: number;
};

const RealtimeCtx = createContext<RealtimeContextValue | null>(null);

function clean(n: NotificationPayload): NotificationPayload {
  return { ...n, link: safeInternalLink(n.link) ?? undefined };
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<NotificationPayload[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [boardVersion, setBoardVersion] = useState(0);
  const esRef = useRef<EventSource | null>(null);

  // Load the SAVED notifications from the server (survives reloads and offline time).
  const load = useCallback(async () => {
    try {
      const res = await api<{
        data: { items: (NotificationPayload & { link: string | null })[]; unreadCount: number };
      }>("/notifications");
      setNotifications(res.data.items.map((n) => clean({ ...n, link: n.link ?? undefined })));
      setUnreadCount(res.data.unreadCount);
    } catch {
      /* not signed in yet or offline: the live stream still works */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const MAX_RETRIES = 5;

    function connect() {
      if (cancelled || retries >= MAX_RETRIES) return;

      try {
        // Relative path so it goes through the Next.js rewrite proxy
        const es = new EventSource(`/api/v1/notifications/stream`, { withCredentials: true });
        esRef.current = es;

        es.onopen = () => {
          retries = 0;
          void load(); // catch up on anything missed while disconnected
        };

        es.addEventListener("notification", (event) => {
          try {
            const data = clean(JSON.parse((event as MessageEvent).data) as NotificationPayload);
            setNotifications((prev) => {
              if (data.id && prev.some((n) => n.id === data.id)) return prev;
              return [data, ...prev].slice(0, 30);
            });
            setUnreadCount((prev) => prev + 1);
          } catch {
            /* ignore */
          }
        });

        es.addEventListener("board-changed", () => {
          setBoardVersion((v) => v + 1);
        });

        es.onerror = () => {
          es.close();
          esRef.current = null;
          retries++;
          if (retries < MAX_RETRIES && !cancelled) {
            retryTimer = setTimeout(connect, Math.min(30_000, 1000 * Math.pow(2, retries)));
          }
        };
      } catch {
        /* ignore */
      }
    }

    connect();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      esRef.current?.close();
    };
  }, [load]);

  // Marks read on the server. The list is KEPT (never deleted) so you can still read it.
  const markAllRead = useCallback(() => {
    setUnreadCount(0);
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
    );
    api("/notifications/read-all", { method: "POST" }).catch(() => {
      /* next load() reconciles */
    });
  }, []);

  return (
    <RealtimeCtx.Provider value={{ notifications, unreadCount, markAllRead, boardVersion }}>
      {children}
    </RealtimeCtx.Provider>
  );
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeCtx);
  if (!ctx) {
    throw new Error("useRealtime must be used inside <RealtimeProvider>");
  }
  return ctx;
}

export function useBoardRealtime(callback: () => void, debounceMs = 500) {
  const { boardVersion } = useRealtime();
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  const lastVersionRef = useRef(boardVersion);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (boardVersion === lastVersionRef.current) return;
    lastVersionRef.current = boardVersion;

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      callbackRef.current();
    }, debounceMs);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [boardVersion, debounceMs]);
}
