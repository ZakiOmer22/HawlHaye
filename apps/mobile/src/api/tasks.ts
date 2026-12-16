import { data, request } from "./client";
import { STATUSES } from "./types";
import type { Attachment, Task, TaskStatus, UserLite } from "./types";

/** Board columns the way the web normalises them (array or `{ tasks, total }`). */
type BoardColumnPayload = Task[] | { tasks: Task[]; total: number };
export type BoardRaw = Partial<Record<TaskStatus, BoardColumnPayload>>;

export interface NormalizedBoard {
  tasks: Record<TaskStatus, Task[]>;
  totals: Record<TaskStatus, number>;
}

export const emptyColumns = (): Record<TaskStatus, Task[]> => ({
  UNASSIGNED: [],
  ASSIGNED: [],
  IN_PROGRESS: [],
  BLOCKED: [],
  REVIEW: [],
  COMPLETED: [],
});
export const emptyTotals = (): Record<TaskStatus, number> => ({
  UNASSIGNED: 0,
  ASSIGNED: 0,
  IN_PROGRESS: 0,
  BLOCKED: 0,
  REVIEW: 0,
  COMPLETED: 0,
});

function isColumnPayload(value: unknown): value is { tasks: Task[]; total: number } {
  if (typeof value !== "object" || value === null) return false;
  return "tasks" in value && Array.isArray((value as { tasks: unknown }).tasks);
}

export function normalizeBoard(raw: unknown): NormalizedBoard {
  const tasks = emptyColumns();
  const totals = emptyTotals();
  if (!raw || typeof raw !== "object") return { tasks, totals };
  const r = raw as BoardRaw;
  for (const status of STATUSES) {
    const value = r[status];
    if (Array.isArray(value)) {
      tasks[status] = value;
      totals[status] = value.length;
    } else if (isColumnPayload(value)) {
      tasks[status] = value.tasks;
      totals[status] = value.total ?? value.tasks.length;
    }
  }
  return { tasks, totals };
}

export interface BoardFilters {
  mine?: boolean;
  q?: string;
  categoryId?: string | null;
  overdue?: boolean;
}

export async function loadBoard(f: BoardFilters = {}): Promise<NormalizedBoard> {
  const params: string[] = [];
  if (f.mine) params.push("mine=true");
  if (f.q) params.push(`q=${encodeURIComponent(f.q)}`);
  if (f.categoryId) params.push(`categoryId=${encodeURIComponent(f.categoryId)}`);
  if (f.overdue) params.push("overdue=true");
  params.push(`_t=${Date.now()}`);
  return normalizeBoard(await data<unknown>(`/tasks/board?${params.join("&")}`));
}

export type AssignableUser = Pick<UserLite, "id" | "fullName" | "role">;
/** Same endpoint the web's create / assign modals use. */
export const assignableUsers = () => data<AssignableUser[]>("/users/assignable");

export interface CreateTaskInput {
  title: string;
  description?: string;
  categoryId: string;
  officeId: string;
  priority: string;
  dueDate?: string;
  ownerId?: string;
}
export const createTask = (body: CreateTaskInput) => data<Task>("/tasks", { method: "POST", body });

export const myTasks = () => data<Task[]>("/tasks?mine=true&take=200");
export const reviewTasks = () => data<Task[]>(`/tasks?status=REVIEW&take=100&_t=${Date.now()}`);

export type TaskWithActions = Task & { allowedActions?: TaskStatus[] };
export const taskById = (id: string) => data<TaskWithActions>(`/tasks/${id}?_t=${Date.now()}`);

export const taskAttachments = (id: string) =>
  data<Attachment[]>(`/tasks/${id}/attachments?_t=${Date.now()}`);

export interface SignedAttachment {
  url: string;
  mimeType?: string;
  fileName: string;
  expiresIn: number;
}

// ── Notifications (same endpoints as the web bell) ──────────
export interface AppNotification {
  id?: string;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  createdAt?: string;
  readAt?: string | null;
}
export const loadNotifications = () =>
  data<{ items: AppNotification[]; unreadCount: number }>("/notifications");
export const markAllNotificationsRead = () =>
  request<void>("/notifications/read-all", { method: "POST" });
export const markNotificationRead = (id: string) =>
  request<void>(`/notifications/${id}/read`, { method: "POST" });
