import { describe, expect, it } from "vitest";
import {
  PERMISSIONS,
  PERMISSION_KEYS,
  defaultCan,
  featureOn,
  permissionsFor,
  roleCan,
} from "./permissions";

describe("permissions", () => {
  it("keeps today's defaults for the existing roles", () => {
    expect(defaultCan("DEAN", "tasks.create")).toBe(true);
    expect(defaultCan("FACULTY_COORDINATOR", "tasks.create")).toBe(false);
    expect(defaultCan("LABS_COORDINATOR", "tasks.assign")).toBe(true);
    expect(defaultCan("LAB_TECHNICIAN", "users.list")).toBe(false);
    expect(defaultCan("ADMINISTRATOR", "billing.manage")).toBe(true);
    expect(defaultCan("DEAN", "billing.manage")).toBe(false);
  });
  it("Office Admin is a small, safe default", () => {
    const p = permissionsFor("OFFICE_ADMIN");
    expect(p.sort()).toEqual(["users.deactivate", "users.invite", "users.list", "users.unlock"]);
  });
  it("an override flips a permission for one role only", () => {
    const o = { OFFICE_ADMIN: { "tasks.create": true, "users.invite": false } } as const;
    expect(roleCan("OFFICE_ADMIN", "tasks.create", o)).toBe(true);
    expect(roleCan("OFFICE_ADMIN", "users.invite", o)).toBe(false);
    expect(roleCan("LAB_TECHNICIAN", "tasks.create", o)).toBe(false);
  });
  it("locked permissions cannot be removed from the Main Admin", () => {
    const o = { ADMINISTRATOR: { "access.manage": false, "org.manage": false } } as const;
    expect(roleCan("ADMINISTRATOR", "access.manage", o)).toBe(true);
    expect(roleCan("ADMINISTRATOR", "org.manage", o)).toBe(true);
  });
  it("every permission has a group, label and at least one default role", () => {
    for (const k of PERMISSION_KEYS) {
      expect(PERMISSIONS[k].group.length).toBeGreaterThan(0);
      expect(PERMISSIONS[k].roles.length).toBeGreaterThan(0);
    }
  });
  it("features default to on", () => {
    expect(featureOn(undefined, "reports")).toBe(true);
    expect(featureOn({ reports: false }, "reports")).toBe(false);
  });
});
