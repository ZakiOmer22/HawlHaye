import type { Role } from "./roles";

/**
 * ACTION PERMISSIONS: one named switch per thing a role may do on the API.
 * `roles` is the built-in default. A Main Admin can switch any of them on or off per role for their own
 * organisation (stored in organizations.access); nothing here needs a redeploy to change behaviour.
 * `locked` permissions can never be removed from ADMINISTRATOR, so nobody can lock themselves out.
 */
type Def = { group: string; label: string; roles: readonly Role[]; locked?: boolean };
const A: Role = "ADMINISTRATOR",
  D: Role = "DEAN",
  P: Role = "DEPUTY",
  F: Role = "FACULTY_COORDINATOR",
  L: Role = "LABS_COORDINATOR",
  O: Role = "OFFICE_ADMIN";

export const PERMISSIONS = {
  "users.list": { group: "People", label: "See the list of people", roles: [A, D, P, O] },
  "users.invite": { group: "People", label: "Invite people and manage invites", roles: [A, D, O] },
  "users.edit": { group: "People", label: "Edit a person (name, role, office)", roles: [A, D] },
  "users.deactivate": {
    group: "People",
    label: "Deactivate and reactivate people",
    roles: [A, D, O],
  },
  "users.unlock": { group: "People", label: "Unlock accounts", roles: [A, D, O] },
  "users.hierarchy": { group: "People", label: "Set who reports to whom", roles: [A, D, P] },
  "users.resetlink": { group: "People", label: "Create password reset links", roles: [A] },
  "offices.manage": { group: "Offices", label: "Create and edit offices", roles: [A, D] },
  "categories.manage": {
    group: "Offices",
    label: "Create and edit categories",
    roles: [A, D, F, L],
  },
  "categories.archive": { group: "Offices", label: "Archive categories", roles: [A, D] },
  "tasks.create": { group: "Tasks", label: "Create tasks", roles: [D, P] },
  "tasks.edit": { group: "Tasks", label: "Edit task details", roles: [D, P] },
  "tasks.assign": { group: "Tasks", label: "Assign tasks", roles: [D, P, F, L] },
  "tasks.delete": { group: "Tasks", label: "Delete tasks", roles: [A, D] },
  "dailyreports.submit": { group: "Reports", label: "File the daily report", roles: [F, L] },
  "dailyreports.review": { group: "Reports", label: "See all daily reports", roles: [D, P] },
  "reports.view": { group: "Reports", label: "Open reports", roles: [D, P, A, F, L] },
  "reports.detail": {
    group: "Reports",
    label: "Detailed reports and exports",
    roles: [A, D, P, F, L],
  },
  "reports.leadership": { group: "Reports", label: "Leadership summary", roles: [D, P, A] },
  "reports.full": { group: "Reports", label: "Organisation-wide report", roles: [A, D, P] },
  "audit.view": { group: "System", label: "View the audit log", roles: [A, D, P] },
  "audit.verify": { group: "System", label: "Verify audit log integrity", roles: [A] },
  "org.manage": { group: "System", label: "Organisation settings", roles: [A], locked: true },
  "billing.manage": { group: "System", label: "Plan and billing", roles: [A], locked: true },
  "access.manage": {
    group: "System",
    label: "Change roles and features",
    roles: [A],
    locked: true,
  },
} as const satisfies Record<string, Def>;

export type Permission = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as Permission[];
export type PermissionOverrides = Partial<Record<Role, Partial<Record<Permission, boolean>>>>;

/** Optional parts of the product a Main Admin can switch off for the whole organisation. */
export const FEATURES = {
  reports: "Reports",
  dailyReports: "Daily coordinator reports",
  support: "Support tickets",
  audit: "Audit log",
} as const;
export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];
export type FeatureFlags = Partial<Record<FeatureKey, boolean>>;

export interface AccessConfig {
  overrides?: PermissionOverrides;
  features?: FeatureFlags;
  /** Per-organisation billing rules set by the provider. */
  billing?: BillingRules;
}

export interface BillingRules {
  /** Length of one billing period in days (default 30). */
  periodDays?: number;
  /** Days of grace after the paid-until date before access stops (default: server setting). */
  graceDays?: number;
}

export function isPermission(k: string): k is Permission {
  return Object.prototype.hasOwnProperty.call(PERMISSIONS, k);
}

export function defaultCan(role: Role, perm: Permission): boolean {
  return (PERMISSIONS[perm].roles as readonly Role[]).includes(role);
}

export function roleCan(
  role: Role,
  perm: Permission,
  overrides?: PermissionOverrides | null,
): boolean {
  const def = PERMISSIONS[perm] as Def;
  if (def.locked && role === "ADMINISTRATOR") return true;
  const o = overrides?.[role]?.[perm];
  return typeof o === "boolean" ? o : defaultCan(role, perm);
}

export function permissionsFor(role: Role, overrides?: PermissionOverrides | null): Permission[] {
  return PERMISSION_KEYS.filter((k) => roleCan(role, k, overrides));
}

/**
 * Features that start OFF for everyone and are switched on per organisation.
 * Use this for anything built for one college: add the key to FEATURES, list it here, then
 * turn it on for that college only. Empty today.
 */
export const FEATURE_DEFAULT_OFF: readonly FeatureKey[] = [];

export function featureDefault(key: FeatureKey): boolean {
  return !FEATURE_DEFAULT_OFF.includes(key);
}

export function featureOn(flags: FeatureFlags | null | undefined, key: FeatureKey): boolean {
  const v = flags?.[key];
  return typeof v === "boolean" ? v : featureDefault(key);
}
