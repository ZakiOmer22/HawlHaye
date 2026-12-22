import { describe, expect, it } from "vitest";
import { cleanAccess } from "./access";

describe("cleanAccess", () => {
  it("drops unknown roles, permissions and non-boolean values", () => {
    const c = cleanAccess({
      overrides: {
        OFFICE_ADMIN: { "tasks.create": true, "nope.nope": true, "users.invite": "yes" },
        GHOST: { "tasks.create": true },
      },
      features: { reports: false, bogus: false, audit: "no" },
    });
    expect(c.overrides).toEqual({ OFFICE_ADMIN: { "tasks.create": true } });
    expect(c.features).toEqual({ reports: false });
  });
  it("survives garbage", () => {
    expect(cleanAccess(null)).toEqual({ overrides: {}, features: {} });
    expect(cleanAccess("x")).toEqual({ overrides: {}, features: {} });
  });
});

describe("billing rules", () => {
  it("keeps valid rules and drops bad ones", () => {
    expect(cleanAccess({ billing: { periodDays: 90, graceDays: 3 } }).billing).toEqual({
      periodDays: 90,
      graceDays: 3,
    });
    expect(cleanAccess({ billing: { periodDays: 0, graceDays: 999 } }).billing).toBeUndefined();
    expect(cleanAccess({ billing: "x" }).billing).toBeUndefined();
  });
});
