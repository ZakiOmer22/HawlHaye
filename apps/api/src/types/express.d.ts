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
      };
    }
  }
}

export {};
