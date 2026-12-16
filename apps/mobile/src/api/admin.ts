import { data, request } from "./client";
import type { Role } from "./types";

export type OfficeType = "FACULTY" | "LABS" | "ADMINISTRATION";

export interface AdminOffice {
  id: string;
  name: string;
  type: OfficeType;
  active: boolean;
}
export interface AdminCategory {
  id: string;
  name: string;
  color?: string | null;
  active: boolean;
}
export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  officeId: string | null;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  lockedUntil?: string | null;
  failedLoginCount?: number;
}
export interface AdminInvite {
  id: string;
  email: string;
  fullName?: string | null;
  role: Role;
  officeId: string | null;
  expiresAt: string;
  invitedBy?: { fullName: string } | null;
}
export interface HierarchyRow {
  id: string;
  fullName: string;
  email: string;
  role: string;
  supervisorId: string | null;
  coordinatorLinks: { coordinatorId: string }[];
}
export interface AuditActor {
  id: string;
  fullName: string;
  role: Role;
}
export interface AuditEntry {
  id: string;
  actorId: string | null;
  actor: AuditActor | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  ip: string | null;
  userAgent: string | null;
  meta: unknown;
  hash: string;
  prevHash: string | null;
  createdAt: string;
}
export interface AuditVerifyResult {
  total: number;
  verified: number;
  tampered: number;
  chainIntact: boolean;
  contentIntact: boolean;
  brokenAt: string | null;
  capped: boolean;
}
export interface AuditFilters {
  q?: string;
  actorId?: string;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
}
export type ServiceStatus = "up" | "down" | "not_configured";
export interface SystemLogEntry {
  id: string;
  action: string;
  entityType: string;
  actorName: string;
  ip: string;
  timestamp: string;
}
export interface SystemHealth {
  status: "healthy" | "degraded" | "down";
  uptime: number;
  environment: string;
  nodeVersion: string;
  metrics: {
    cpuUsage: number;
    memoryUsed: number;
    memoryTotal: number;
    diskUsed: number;
    diskTotal: number;
  };
  services: { database: ServiceStatus; cache: ServiceStatus; api: ServiceStatus };
  recentLogs: SystemLogEntry[];
  osInfo: { platform: string; arch: string; hostname: string; cores: number };
}

function qs(p: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(p)) {
    if (v !== undefined && v !== "") parts.push(`${k}=${encodeURIComponent(String(v))}`);
  }
  return parts.join("&");
}

export const AdminApi = {
  // users
  users: () => data<AdminUserRow[]>("/users?includeInactive=true"),
  lite: () => data<HierarchyRow[]>("/users"),
  invites: () => data<AdminInvite[]>("/users/invites"),
  invite: (b: {
    email: string;
    role: Role;
    officeId?: string;
    fullName?: string;
    phone?: string;
  }) => data<{ token?: string }>("/users/invite", { method: "POST", body: b }),
  revokeInvite: (id: string) => request(`/users/invites/${id}`, { method: "DELETE" }),
  unlockUser: (id: string) => request(`/users/${id}/unlock`, { method: "POST" }),
  resetLink: (id: string) =>
    data<{ resetUrl: string; expiresAt: string }>(`/users/${id}/reset-link`, { method: "POST" }),
  reactivateUser: (id: string) => request(`/users/${id}/reactivate`, { method: "POST" }),
  deactivateUser: (id: string, reason: string, note?: string) =>
    request(`/users/${id}/deactivate`, { method: "POST", body: { reason, note } }),
  updateUser: (id: string, b: { role: Role; officeId: string | null }) =>
    request(`/users/${id}`, { method: "PATCH", body: b }),
  deleteUser: (id: string) => request(`/users/${id}`, { method: "DELETE" }),
  resendInvite: (id: string) =>
    data<{ token?: string }>(`/users/${id}/resend-invite`, { method: "POST" }),
  impersonate: (id: string) => request(`/auth/impersonate/${id}`, { method: "POST" }),
  setHierarchy: (id: string, b: { supervisorId?: string | null; coordinatorIds?: string[] }) =>
    request(`/users/${id}/hierarchy`, { method: "PATCH", body: b }),

  // offices
  offices: () => data<AdminOffice[]>("/offices?includeInactive=true"),
  officesActive: () => data<AdminOffice[]>("/offices"),
  createOffice: (b: { name: string; type: OfficeType }) =>
    request("/offices", { method: "POST", body: b }),
  updateOffice: (id: string, b: { name?: string; type?: OfficeType; active?: boolean }) =>
    request(`/offices/${id}`, { method: "PATCH", body: b }),
  deactivateOffice: (id: string, reason: string, note?: string) =>
    request(`/offices/${id}/deactivate`, { method: "POST", body: { reason, note } }),
  deleteOffice: (id: string) => request(`/offices/${id}`, { method: "DELETE" }),

  // categories
  categories: () => data<AdminCategory[]>("/categories?includeInactive=true"),
  createCategory: (b: { name: string; color: string }) =>
    request("/categories", { method: "POST", body: b }),
  updateCategory: (id: string, b: { name?: string; color?: string; active?: boolean }) =>
    request(`/categories/${id}`, { method: "PATCH", body: b }),
  deactivateCategory: (id: string, reason: string, note?: string) =>
    request(`/categories/${id}/deactivate`, { method: "POST", body: { reason, note } }),
  deleteCategory: (id: string) => request(`/categories/${id}`, { method: "DELETE" }),

  // audit
  audit: (take: number, skip: number, f: AuditFilters) =>
    request<{ data: AuditEntry[]; meta: { total: number } }>(`/audit?${qs({ take, skip, ...f })}`),
  verifyAudit: (from?: string, to?: string) =>
    data<AuditVerifyResult>(`/audit/verify?${qs({ from, to })}`),

  // system
  health: () => data<SystemHealth>("/admin/system/health"),
};
