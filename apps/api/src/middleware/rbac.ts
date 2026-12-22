import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { FeatureKey, Permission, Role } from "@hawl/shared";
import { getAccess } from "../lib/access";
import { roleCan, featureOn } from "@hawl/shared";

/** Legacy fixed-role gate. Prefer requirePermission: it can be changed per organisation without a deploy. */
export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "unauthenticated" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    next();
  };
}

/** Deny by default. Allowed when the caller's role has ANY of the listed permissions (defaults + org overrides). */
export function requirePermission(...perms: Permission[]): RequestHandler {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: "unauthenticated" });
      return;
    }
    const user = req.user;
    getAccess(user.orgId)
      .then((cfg) => {
        if (perms.some((p) => roleCan(user.role, p, cfg.overrides))) return next();
        res.status(403).json({ error: "forbidden" });
      })
      .catch(next);
  };
}

/** 403 when the organisation has switched this part of the product off. */
export function requireFeature(key: FeatureKey): RequestHandler {
  return (req, res, next) => {
    if (!req.user) return next(); // auth runs first; this gate only decorates
    getAccess(req.user.orgId)
      .then((cfg) => {
        if (featureOn(cfg.features, key)) return next();
        res.status(403).json({ error: "feature_disabled", feature: key });
      })
      .catch(next);
  };
}
