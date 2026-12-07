// apps/web/components/admin/plans.ts
// Draft plan catalogue for the upcoming SaaS version. Edit the numbers here; nothing is enforced yet.
export type PlanId = "FREE" | "STANDARD" | "PRO" | "INSTITUTION";

export interface PlanDef {
  id: PlanId;
  users: number | null; // null = unlimited
  offices: number | null;
  storageGb: number | null;
  tenants: number | null;
  auditDays: number | null;
  features: ("export" | "designer" | "backups" | "sso" | "api" | "support")[];
}

export const PLANS: PlanDef[] = [
  { id: "FREE", users: 25, offices: 3, storageGb: 5, tenants: 1, auditDays: 30, features: [] },
  {
    id: "STANDARD",
    users: 100,
    offices: 10,
    storageGb: 25,
    tenants: 1,
    auditDays: 180,
    features: ["export", "backups"],
  },
  {
    id: "PRO",
    users: 500,
    offices: 50,
    storageGb: 100,
    tenants: 3,
    auditDays: 365,
    features: ["export", "designer", "backups", "api"],
  },
  {
    id: "INSTITUTION",
    users: null,
    offices: null,
    storageGb: 1024,
    tenants: null,
    auditDays: null,
    features: ["export", "designer", "backups", "api", "sso", "support"],
  },
];
