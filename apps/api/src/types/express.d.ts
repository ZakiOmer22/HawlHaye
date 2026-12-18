import type { Role } from "../../generated/prisma/client";

declare global {
  namespace Express {
    interface Request {
      user?: {
        impersonatedById?: string | null;
        id: string;
        email: string;
        role: Role;
        officeId: string | null;
        /** Organisation whose data this request sees (the child org while a parent admin is switched in). */
        orgId: string;
        /** The user's own organisation. Differs from orgId only while switched into a sub-organisation. */
        homeOrgId: string;
        /** Administrator of the vendor org (PROVIDER_ORG_ID): may manage every customer organisation. */
        isProvider: boolean;
      };
    }
  }
}

export {};
