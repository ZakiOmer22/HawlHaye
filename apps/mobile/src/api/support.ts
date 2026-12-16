import { data, request } from "./client";
import type { Priority, Role, TicketStatus } from "./types";

export type { TicketStatus };

export interface SupportAuthor {
  id: string;
  fullName: string;
  role: Role | string;
}
export interface SupportReply {
  id: string;
  message: string;
  imageUrl?: string | null;
  createdAt: string;
  author: SupportAuthor;
}
export interface SupportTicketRow {
  id: string;
  subject: string;
  status: TicketStatus;
  priority: Priority;
  category: string;
  createdAt: string;
  replies: { id: string }[];
}
export interface SupportTicket {
  id: string;
  subject: string;
  description: string;
  imageUrl?: string | null;
  status: TicketStatus;
  priority: Priority;
  category: string;
  createdAt: string;
  createdBy: SupportAuthor;
  replies: SupportReply[];
}
export interface PickedImage {
  uri: string;
  name: string;
  type: string;
}

export interface HelpArticle {
  id: string;
  title: string;
  content: string;
  videoUrl?: string | null;
  fileUrl?: string | null;
}
export interface HelpCategory {
  id: string;
  name: string;
  slug: string;
  icon?: string | null;
  articles: HelpArticle[];
}

export interface Passkey {
  id: string;
  createdAt: string;
}

export const SupportApi = {
  tickets: () => data<SupportTicketRow[]>(`/tickets?_t=${Date.now()}`),
  ticket: (id: string) => data<SupportTicket>(`/tickets/${id}?_t=${Date.now()}`),
  createTicket: (t: {
    subject: string;
    description: string;
    category: string;
    priority: string;
  }) => {
    const form = new FormData();
    form.append("subject", t.subject);
    form.append("description", t.description);
    form.append("category", t.category);
    form.append("priority", t.priority);
    return data<SupportTicketRow>("/tickets", { method: "POST", form });
  },
  reply: (id: string, message: string, image: PickedImage | null) => {
    const form = new FormData();
    form.append("message", message);
    if (image) form.append("image", image as unknown as Blob);
    return request<unknown>(`/tickets/${id}/reply`, { method: "POST", form, timeoutMs: 60_000 });
  },
  setStatus: (id: string, status: TicketStatus) =>
    request<unknown>(`/tickets/${id}`, { method: "PATCH", body: { status } }),

  help: () => data<HelpCategory[]>("/help"),

  passkeys: () => data<Passkey[]>("/auth/passkeys"),
  passkeyRegisterOptions: (password: string) =>
    data<Record<string, unknown>>("/auth/passkeys/register/options", {
      headers: { "X-Confirm-Password": password },
    }),
  passkeyRegisterVerify: (response: unknown) =>
    data<{ verified: boolean }>("/auth/passkeys/register/verify", {
      method: "POST",
      body: response,
    }),
  deletePasskey: (id: string, password: string) =>
    request<void>(`/auth/passkeys/${id}`, {
      method: "DELETE",
      headers: { "X-Confirm-Password": password },
    }),
  setup2FA: (password: string) =>
    data<{ secret: string; qrCodeUrl: string }>("/auth/2fa/setup", {
      method: "POST",
      body: { password },
    }),
  verify2FA: (token: string) =>
    data<{ success: boolean; backupCodes?: string[] }>("/auth/2fa/verify", {
      method: "POST",
      body: { token },
    }),
  disable2FA: (password: string, token: string) =>
    request<unknown>("/auth/2fa/disable", { method: "POST", body: { password, token } }),
  backupRemaining: () => data<{ remaining: number }>("/auth/2fa/backup-codes"),
  regenerateBackup: (password: string, token: string) =>
    data<{ backupCodes: string[] }>("/auth/2fa/backup-codes/regenerate", {
      method: "POST",
      body: {
        password,
        token,
        ...(/^\d{6}$/.test(token) ? {} : { isBackupCode: true }),
      },
    }),
};
