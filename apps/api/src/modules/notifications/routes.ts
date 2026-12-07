import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/async";
import { notificationBus } from "../../lib/events";
import { prisma } from "../../lib/prisma";

export const notificationsRouter = Router();

const MAX_SSE_PER_USER = 5;
const sseCounts = new Map<string, number>();

// Latest notifications + unread count (the bell loads this on every page load).
notificationsRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30 }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    res.json({ data: { items, unreadCount } });
  }),
);

notificationsRouter.post(
  "/read-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.status(204).end();
  }),
);

notificationsRouter.post(
  "/:id/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { id: String(req.params.id).slice(0, 64), userId: req.user!.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.status(204).end();
  }),
);

notificationsRouter.get(
  "/stream",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const open = sseCounts.get(userId) ?? 0;
    if (open >= MAX_SSE_PER_USER) {
      res.status(429).json({ error: "too_many_requests", message: "Too many open streams" });
      return;
    }
    sseCounts.set(userId, open + 1);

    // 1. Set production-ready SSE headers
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no"); // Critical for Nginx/Vercel proxies

    // 2. Tell the client to wait 5 seconds before reconnecting if disconnected
    res.write("retry: 5000\n\n");

    // 3. Flush headers immediately so the client knows the connection is open
    res.flushHeaders();
    res.write(": connected\n\n");

    // 4. Heartbeat to keep the connection alive through firewalls (15s)
    const heartbeat = setInterval(() => {
      res.write(": ping\n\n");
    }, 15_000);

    // 5. Event Listeners
    const onNotification = (payload: unknown) => {
      res.write(`event: notification\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const onBoardChanged = () => {
      res.write(`event: board-changed\ndata: {}\n\n`);
    };

    notificationBus.on(`user:${userId}`, onNotification);
    notificationBus.on("board-changed", onBoardChanged);

    // 6. Cleanup on disconnect to prevent memory leaks
    req.on("close", () => {
      clearInterval(heartbeat);
      const n = (sseCounts.get(userId) ?? 1) - 1;
      if (n <= 0) sseCounts.delete(userId);
      else sseCounts.set(userId, n);
      notificationBus.off(`user:${userId}`, onNotification);
      notificationBus.off("board-changed", onBoardChanged);
      res.end();
    });
  }),
);
