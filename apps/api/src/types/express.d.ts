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
        orgId: string;
        /** Administrator of the vendor org (PROVIDER_ORG_ID): may manage every customer organisation. */
        isProvider: boolean;
      };
    }
  }
}

export {};
