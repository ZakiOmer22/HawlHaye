import { EventEmitter } from "node:events";
import { prismaUnscoped } from "./prisma";
import { logger } from "./logger";

class NotificationBus extends EventEmitter {}
export const notificationBus = new NotificationBus();
notificationBus.setMaxListeners(1000);

export type NotificationPayload = {
  type: string;
  title: string;
  message: string;
  link?: string;
};

/** Saves the notification (so it survives reloads and offline users), then pushes it live over SSE. */
export function emitNotification(userId: string, payload: NotificationPayload) {
  void prismaUnscoped.user
    .findUnique({ where: { id: userId }, select: { orgId: true } })
    .then((u) => {
      if (!u) throw new Error("notification user not found");
      return prismaUnscoped.notification.create({
        data: {
          orgId: u.orgId,
          userId,
          type: payload.type.slice(0, 40),
          title: payload.title.slice(0, 200),
          message: payload.message.slice(0, 1000),
          link: payload.link ?? null,
        },
      });
    })
    .then((n) => {
      notificationBus.emit(`user:${userId}`, { ...payload, id: n.id, createdAt: n.createdAt });
    })
    .catch((err) => {
      logger.error({ err }, "failed to persist notification");
      notificationBus.emit(`user:${userId}`, payload); // still deliver live
    });
}

export function emitBoardChanged() {
  notificationBus.emit("board-changed");
}
